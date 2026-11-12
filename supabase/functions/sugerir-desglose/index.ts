// Edge Function: sugerir-desglose
// Para los movimientos de Bancolombia que siguen pendientes, propone el socio
// y el desglose por conceptos. Solo lee y propone: no escribe nada. Lo que la
// tesorería apruebe se guarda desde la app con natillera_conciliar_extracto.
//
// auth: 'user' — todas las lecturas van con el cliente del usuario (RLS manda)
// y solo responde a quien puede escribir en la natillera.
//
// Privacidad: los números de cuenta no salen hacia la API de Claude. La cuenta
// se resuelve aquí a un socio y al modelo solo le llega esa pista.
import { withSupabase } from "npm:@supabase/server";
import Anthropic from "npm:@anthropic-ai/sdk@^1.8.0";
import { z } from "npm:zod@4";
import {
  armarRespuesta,
  CONCEPTOS,
  construirMovimientos,
  construirSistema,
  patronesPorSocio,
  type Movimiento,
  type SocioCtx,
} from "./logica.ts";

const MODELO = "claude-opus-5-5";

const requestSchema = z.object({
  limite: z.number().int().min(1).max(40).default(20),
  /** Movimientos que ya se mostraron en esta sesión: no se vuelven a pedir. */
  excluir_ids: z.array(z.number().int()).max(1000).default([]),
  /** Para pedir sugerencia de movimientos puntuales. */
  extracto_ids: z.array(z.number().int()).min(1).max(40).optional(),
});

// Filas de la base: se validan aquí para no depender de tipos generados.
const numero = z.coerce.number();
const filaMovimiento = z.object({
  id: numero,
  fecha: z.string(),
  descripcion: z.string().nullable(),
  monto: numero,
  dependencia: z.string().nullable(),
});
const filaSocio = z.object({
  id: numero,
  nombre: z.string(),
  tipo: z.string(),
  cuota_sostenimiento: numero.nullable(),
});
const filaEjemplo = z.object({
  extracto_id: numero,
  transacciones: z.object({ socio_id: numero, concepto: z.string(), valor: numero }),
});
const filaCuenta = z.object({ dependencia: z.string(), socio_id: numero });
const filaPrestamo = z.object({ socio_id: numero, saldo_pendiente: numero, tasa_interes: numero.nullable() });
const filaActividad = z.object({ nombre: z.string(), valor_boleta: numero.nullable() });

// Lo que debe devolver el modelo. Salida estructurada (no herramienta forzada).
const ESQUEMA_SALIDA = {
  type: "object",
  properties: {
    propuestas: {
      type: "array",
      items: {
        type: "object",
        properties: {
          extracto_id: { type: "integer" },
          socio_id: { anyOf: [{ type: "integer" }, { type: "null" }] },
          lineas: {
            type: "array",
            items: {
              type: "object",
              properties: {
                concepto: { type: "string", enum: [...CONCEPTOS] },
                valor: { type: "integer" },
              },
              required: ["concepto", "valor"],
              additionalProperties: false,
            },
          },
          razon: { type: "string" },
          confianza: { type: "string", enum: ["alta", "media", "baja"] },
        },
        required: ["extracto_id", "socio_id", "lineas", "razon", "confianza"],
        additionalProperties: false,
      },
    },
  },
  required: ["propuestas"],
  additionalProperties: false,
};

const salidaSchema = z.object({
  propuestas: z.array(
    z.object({
      extracto_id: z.number(),
      socio_id: z.number().nullable(),
      lineas: z.array(z.object({ concepto: z.enum(CONCEPTOS), valor: z.number() })),
      razon: z.string(),
      confianza: z.enum(["alta", "media", "baja"]),
    }),
  ),
});

const fallo = (status: number, error: string) => Response.json({ error }, { status });

Deno.serve(
  withSupabase({ auth: "user" }, async (req, ctx) => {
    if (req.method !== "POST") return fallo(405, "Método no permitido.");

    const cuerpo = requestSchema.safeParse(await req.json().catch(() => ({})));
    if (!cuerpo.success) return fallo(400, "Solicitud inválida.");
    const { limite, excluir_ids, extracto_ids } = cuerpo.data;

    const permiso = await ctx.supabase.rpc("natillera_puede_escribir");
    if (permiso.error || permiso.data !== true) {
      return fallo(403, "Solo la tesorería puede pedir sugerencias de conciliación.");
    }

    const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
    if (!apiKey) {
      return fallo(500, "Falta configurar ANTHROPIC_API_KEY en los secretos de las Edge Functions de Supabase.");
    }

    // El 0 (ningún movimiento tiene ese id) evita un filtro "in ()" vacío.
    const base = ctx.supabase
      .from("vw_extracto_estado")
      .select("id, fecha, descripcion, monto, dependencia", { count: "exact" })
      .eq("banco", "Bancolombia")
      .eq("estado", "pendiente")
      .neq("monto", 0)
      .not("fecha", "is", null)
      .not("id", "in", `(${[0, ...excluir_ids].join(",")})`);
    const pendientes = extracto_ids ? base.in("id", extracto_ids) : base;

    const [rMovs, rSocios, rEjemplos, rCuentas, rPrestamos, rActividades] = await Promise.all([
      pendientes.order("fecha", { ascending: false }).order("id", { ascending: false }).limit(limite),
      ctx.supabase
        .from("socios")
        .select("id, nombre, tipo, cuota_sostenimiento")
        .eq("estado", "activo")
        .in("tipo", ["persona", "referido"]),
      // Desgloses hechos en la app (fila_origen negativa): son los ejemplos.
      ctx.supabase
        .from("conciliaciones")
        .select("extracto_id, transacciones!inner(socio_id, concepto, valor)")
        .lt("transacciones.fila_origen", 0)
        .order("id", { ascending: false })
        .limit(1000),
      ctx.supabase.from("vw_dependencia_socio").select("dependencia, socio_id"),
      // Mismo orden que usa natillera_conciliar_extracto para elegir el préstamo.
      ctx.supabase
        .from("prestamos")
        .select("socio_id, saldo_pendiente, tasa_interes")
        .eq("estado", "activo")
        .order("fecha_desembolso", { ascending: false, nullsFirst: false })
        .order("id", { ascending: false }),
      ctx.supabase.from("actividades").select("nombre, valor_boleta").eq("estado", "activa").order("id"),
    ]);

    const errorLectura = [rMovs, rSocios, rEjemplos, rCuentas, rPrestamos, rActividades].find((r) => r.error)?.error;
    if (errorLectura) {
      console.error("sugerir-desglose: lectura", errorLectura.message);
      return fallo(500, `No se pudieron leer los datos de la natillera: ${errorLectura.message}`);
    }

    const movs: Movimiento[] = z.array(filaMovimiento).parse(rMovs.data ?? []);
    const restantes = Math.max(0, (rMovs.count ?? movs.length) - movs.length);
    if (movs.length === 0) return Response.json({ sugerencias: [], sin_sugerencia: [], restantes: 0 });

    const patrones = patronesPorSocio(
      z
        .array(filaEjemplo)
        .parse(rEjemplos.data ?? [])
        .map((e) => ({
          extracto_id: e.extracto_id,
          socio_id: e.transacciones.socio_id,
          concepto: e.transacciones.concepto,
          valor: e.transacciones.valor,
        })),
    );

    const prestamoDe = new Map<number, { saldo: number; tasa: number }>();
    for (const p of z.array(filaPrestamo).parse(rPrestamos.data ?? [])) {
      if (!prestamoDe.has(p.socio_id)) prestamoDe.set(p.socio_id, { saldo: p.saldo_pendiente, tasa: p.tasa_interes ?? 0 });
    }

    const socios = new Map<number, SocioCtx>();
    for (const s of z.array(filaSocio).parse(rSocios.data ?? [])) {
      socios.set(s.id, {
        id: s.id,
        nombre: s.nombre,
        tipo: s.tipo,
        cuota: s.cuota_sostenimiento ?? 0,
        patrones: patrones.get(s.id) ?? [],
        prestamo: prestamoDe.get(s.id) ?? null,
      });
    }

    // Una cuenta solo sirve de pista si apunta a un socio que se puede proponer.
    const cuentaSocio = new Map<string, number>();
    for (const c of z.array(filaCuenta).parse(rCuentas.data ?? [])) {
      if (socios.has(c.socio_id)) cuentaSocio.set(c.dependencia, c.socio_id);
    }

    const actividades = z
      .array(filaActividad)
      .parse(rActividades.data ?? [])
      .map((a) => ({ nombre: a.nombre, valor_boleta: a.valor_boleta ?? 0 }));

    const anthropic = new Anthropic({ apiKey });
    let mensaje;
    try {
      mensaje = await anthropic.beta.messages
        .stream({
          model: MODELO,
          max_tokens: 32000,
          // Si el modelo declina, la API reintenta con el modelo de respaldo.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          output_config: { effort: "medium", format: { type: "json_schema", schema: ESQUEMA_SALIDA } },
          // Reglas + socios: estable entre lotes, así "Cargar más" lee de la caché.
          system: [
            { type: "text", text: construirSistema([...socios.values()], actividades), cache_control: { type: "ephemeral" } },
          ],
          messages: [{ role: "user", content: construirMovimientos(movs, cuentaSocio) }],
        })
        .finalMessage();
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) {
        return fallo(502, "La clave de la API de Claude (ANTHROPIC_API_KEY) no es válida o fue revocada.");
      }
      if (e instanceof Anthropic.RateLimitError) {
        return fallo(429, "La API de Claude está limitando las solicitudes. Intenta de nuevo en un minuto.");
      }
      if (e instanceof Anthropic.APIError) {
        console.error("sugerir-desglose: API de Claude", e.status, e.message);
        return fallo(502, `La API de Claude respondió con un error (${e.status ?? "sin código"}): ${e.message}`);
      }
      throw e;
    }

    console.log(
      JSON.stringify({ evento: "sugerir-desglose", movimientos: movs.length, modelo: mensaje.model, uso: mensaje.usage }),
    );

    if (mensaje.stop_reason === "refusal") {
      return fallo(502, "El modelo declinó responder a este lote. Intenta con menos movimientos.");
    }
    if (mensaje.stop_reason === "max_tokens") {
      return fallo(502, "La respuesta del modelo quedó cortada. Intenta con un lote más pequeño.");
    }

    const texto = mensaje.content.find((b) => b.type === "text");
    let crudo: unknown = null;
    try {
      crudo = texto && texto.type === "text" ? JSON.parse(texto.text) : null;
    } catch {
      crudo = null;
    }
    const salida = salidaSchema.safeParse(crudo);
    if (!salida.success) {
      console.error("sugerir-desglose: salida inválida", salida.error.message);
      return fallo(502, "El modelo no devolvió las sugerencias en el formato esperado. Intenta de nuevo.");
    }

    const { sugerencias, sin_sugerencia } = armarRespuesta(salida.data.propuestas, movs, socios, cuentaSocio);
    return Response.json({ sugerencias, sin_sugerencia, restantes });
  }),
);
