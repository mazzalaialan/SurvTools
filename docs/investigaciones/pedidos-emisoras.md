# Pedidos por el listado oficial de emisoras (borradores, NO enviados)

Redactados el 2026-12-17 para Radio AM/FM (pendiente 30): Argentina y Bolivia no publican un padrón de emisoras con frecuencia, y la app
lo usa para sintonizar con una radio a pilas sin internet (ver `docs/FUENTES-DE-DATOS.md`, Radio AM/FM). **Ninguno se envió.** Salen desde
`contacto.vikarg@gmail.com` (el único correo permitido) y el dueño aprueba cada envío. Canales verificados el 2026-12-17.

## 1. ENACOM (Argentina): Ley 27.275

**Canal:** Trámites a Distancia (TAD, https://tramitesadistancia.gob.ar), trámite «Acceso a la Información Pública», organismo ENACOM.
ENACOM dice en https://www.enacom.gob.ar/transparencia_p6790 que cumple la Ley 27.275 y atiende por TAD. TAD pide ingresar con DNI o clave
fiscal de una persona: **lo presenta el dueño** (no se puede mandar por correo ni desde la sesión). Como contacto se deja
`contacto.vikarg@gmail.com`. Plazo: 15 días hábiles, prorrogables 15 más (art. 11); si no responden, reclamo ante la AAIP. No hace falta
decir para qué se pide (art. 4), pero se cuenta igual.

**Texto para pegar en TAD:**

> Pedido de acceso a la información pública (Ley 27.275)
>
> Somos el proyecto «Herramientas de Supervivencia por VikArg», una app gratuita, sin publicidad y de código abierto (GPL-3.0). Funciona sin conexión y ayuda a prepararse para emergencias: mapas, radio, alertas, primeros auxilios y servicios cercanos. Usamos datos públicos siempre con crédito visible a la fuente, sin alterar sus valores y aclarando en pantalla que la información es «informativa, no oficial».
>
> La app muestra la frecuencia del dial de las emisoras de radio para que, en un corte de luz o sin internet, se las pueda sintonizar con una radio a pilas. Para Brasil, Perú, Chile, Uruguay y Paraguay usamos los listados oficiales que publican sus reguladores; para la Argentina no encontramos un listado público equivalente (en el sitio de ENACOM solo figura la lista de 195 FM adjudicadas en 2019).
>
> En los términos de la Ley 27.275 solicitamos el listado vigente de las emisoras de radiodifusión sonora (AM y FM, incluidas las de baja potencia, comunitarias y estatales) con licencia, permiso, autorización o reconocimiento, con estos datos de cada una, en la medida en que ENACOM los tenga:
>
> 1. Denominación o nombre de fantasía y titular.
> 2. Banda y frecuencia.
> 3. Señal distintiva.
> 4. Localidad, partido o departamento y provincia.
> 5. Coordenadas de la planta transmisora y potencia, si constan.
> 6. Estado (licencia, permiso precario y provisorio, reconocimiento, etc.).
>
> Pedimos, de ser posible, un formato abierto y reutilizable (CSV o planilla). Si el listado ya se publica en algún lugar, alcanza con que nos indiquen dónde. Si alguna parte no pudiera entregarse, pedimos que se entregue el resto (art. 12).
>
> Agradecemos desde ya la atención. Responder a: contacto.vikarg@gmail.com.
>
> Atentamente,
> el equipo del proyecto Herramientas de Supervivencia por VikArg

## 2. ATT (Bolivia): Decreto Supremo 28168

**Canal:** `webmaster@att.gob.bo` («Consultas generales» en https://www.att.gob.bo/contactanos). No hay una casilla de transparencia
publicada; el pedido pide que lo reenvíen si no es el canal. Respaldo: oficina de La Paz (Calle 13 de Calacoto N° 8260, tel. (591-2) 2772266).
Norma: DS 28168 del 17 de mayo de 2005 (Gaceta Oficial de Bolivia), que rige para todo el Poder Ejecutivo, incluidas las entidades autárquicas.

**Borrador en Gmail:** `pedidos-emisoras-att.json`, con `tools/mail/drafts.mjs` (lo corre el dueño, como los de farmacias):
`node tools/mail/drafts.mjs ~/vikarg/deploy/.env docs/investigaciones/pedidos-emisoras-att.json`
