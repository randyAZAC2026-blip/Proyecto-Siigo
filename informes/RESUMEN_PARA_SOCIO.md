# MenTech — resumen del proyecto

Estado al 22 de noviembre de 2026. Informe completo en Word: [`docs/Informe_MenTech.docx`](Informe_MenTech.docx).
Guía técnica para levantarlo en otra máquina: [`docs/MIGRACION.md`](MIGRACION.md).

## Qué es

MenTech es una aplicación web de contabilidad para contadores públicos en Colombia. Toma los documentos electrónicos
que ya están en la DIAN (facturas de venta y compra, notas, documentos soporte y nómina electrónica), los convierte en
asientos contables y genera el plano (Excel o TXT) para subirlo al software contable, sin digitar registro por
registro. También lleva bancos y cartera, cierre, estados financieros, activos fijos y las declaraciones (IVA 300,
retención 350, Régimen Simple 2593, ICA y exógena).

La herramienta es orientativa: las cuentas las elige el contador y no reemplaza su criterio.

## Dónde está

| Qué | Dónde |
|---|---|
| Versión completa | https://gravimentes.vercel.app |
| Versión para clase | https://frontend-siempre-pendientes.vercel.app (hoy muestra todos los módulos) |
| Código | GitHub: `randyAZAC2026-blip/Siempre_Pendientes`, rama `main` |
| Base de datos y acceso | Supabase (Postgres con seguridad por filas, inicio de sesión por correo) |
| Hosting | Vercel: dos proyectos (`gravimentes` y `frontend`) que se publican solos desde `main` |

## Cómo funciona (el mes contable)

1. **Entrar** con el correo (solo correos invitados) y elegir la empresa.
2. **Bajar las facturas de la nube** con el botón del encabezado.
3. **Descargar de la DIAN** con el certificado digital de la empresa y el Excel del token del mes.
4. **Conciliar con la DIAN**: qué falta, qué sobra y qué tiene otro total.
5. Cada XML va solo a **Ventas, Compras o Nómina**, con su asiento propuesto y un semáforo rojo o verde.
6. **Parametrizar** una vez por módulo: comprobantes, cuenta de ingreso, gasto, cuenta por cobrar o por pagar,
   retenciones, IVA, INC, devoluciones y cuentas de nómina. Cada campo despliega las cuentas del PUC de la empresa.
7. **Generar el plano** del mes; cada factura sale una sola vez.
8. **Bancos, cartera, cierre, impuestos y reportes.**

En total: 11 módulos y 42 ventanas.

## Infraestructura en una línea por pieza

- **Navegador:** React 19 + Vite. Lee los XML, arma asientos, calcula impuestos y genera planos. Guarda una copia de
  trabajo en el navegador.
- **Supabase:** guarda empresas, facturas y configuración; la seguridad por filas decide quién ve qué.
- **Funciones de Vercel:** `/api/dian` (certificado digital) y `/api/effi` (Effi ERP). Las llaves se guardan cifradas
  y solo se descifran ahí.
- **Calidad:** GitHub revisa cada cambio (lint, cerca de 980 pruebas, build y las 20 migraciones de la base) antes de
  publicarlo.

## Roles

- **Contador principal:** todo, incluida la parametrización, la configuración, el equipo y el certificado DIAN.
- **Auxiliar:** el trabajo del mes; no cambia cuentas ni lo delicado.
- **Superusuario:** cambia la UVT y las tarifas del Régimen Simple para todos. Se otorga a mano.

Los usuarios se invitan en *Administración → Equipo* con su correo y rol.

## Si vas a trabajar en el código o a pasárselo a otro agente

Lee primero `CLAUDE.md` y `docs/MIGRACION.md`. En resumen:

```bash
git clone https://github.com/randyAZAC2026-blip/Siempre_Pendientes.git
cd Siempre_Pendientes
git checkout -b <tu-rama>
sh scripts/arrancar.sh      # levanta la app en http://localhost:5173
sh scripts/verificar.sh     # lo mismo que revisa GitHub antes de publicar
```

Reglas que no se rompen:

- **Nunca subir directo a `main`:** se publica sola en producción. Siempre rama y pull request.
- **Nunca cambiar `EFFI_CIFRADO`** en Vercel: si cambia, cada empresa debe volver a subir su certificado DIAN.
- **Probar con una base de Supabase de pruebas:** sin configurarla, la copia local usa la base real.
- **No usar la llave `service_role`** de Supabase ni subir secretos o datos reales al repositorio.

## Pendientes y riesgos

- **Proteger `main` en GitHub** (Settings → Branches → exigir las revisiones Frontend y Migraciones).
- **Supabase en plan gratis:** se pausa tras 7 días sin uso; conviene el plan pagado o abrirla antes de cada clase.
- **Respaldos:** activar copias diarias de la base (plan pagado de Supabase) o usar el respaldo de la app.
- **Reglas tributarias:** se actualizan a mano (UVT cada año desde la app; tabla de retención en el código). Hay que
  definir quién lo hace.
- **`EFFI_CIFRADO`:** guardarla en un lugar seguro fuera del código.
