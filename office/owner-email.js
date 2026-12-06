// Email drafts for owners and families, by track. Opened in Gmail (houselotandland@gmail.com) for Harvey to review and send;
// nothing here sends on its own. Every draft carries the mailing address and an opt-out line (CAN-SPAM).
// Fields: {greeting} {property} {property_short} {in_name} {my_name} {company} {phone} {mail_address} {ref_line} {ref_subject}
// Harvey's outreach rule (Dec 6, 2026): owner letters open with warmth about working together. When the owner has passed away
// (every template here), care for the family comes first and the opener says he would be glad (not excited) to help.
// Every draft carries the property's reference code: "(Ref HL-XXXXX)" in the subject and "Reference: HL-XXXXX" above the signature.

const SIGN = {
  en: "{ref_line}With sympathy,\n{my_name}, President\n{company}\nPhone: {phone}\n\n—\n{mail_address}\nIf you'd rather not hear from us, reply \"remove\" and we won't contact you again.",
  es: "{ref_line}Con nuestro más sentido pésame,\n{my_name}, Presidente\n{company}\nTeléfono: {phone}\n\n—\n{mail_address}\nSi prefiere que no le contactemos, responda \"no\" y no le escribiremos más.",
};
// Living owners: Harvey's excitement opener, "Respectfully," closing.
const SIGN_OWNER = {
  en: "{ref_line}Respectfully,\n{my_name}, President\n{company}\nPhone: {phone}\n\n—\n{mail_address}\nIf you'd rather not hear from us, reply \"remove\" and we won't contact you again.",
  es: "{ref_line}Atentamente,\n{my_name}, Presidente\n{company}\nTeléfono: {phone}\n\n—\n{mail_address}\nSi prefiere que no le contactemos, responda \"no\" y no le escribiremos más.",
};
const NOT_OWNER = {
  en: "There's no pressure and no obligation. If you're not the owner, or someone else handles the property, I'd be grateful if you could pass this along to them.",
  es: "No hay presión ni compromiso. Si usted no es el dueño, o si otra persona se encarga de la propiedad, le agradecería que le hiciera llegar este mensaje.",
};
const NOT_YOU = {
  en: "There's no pressure and no obligation, and if the timing isn't right, I understand. If you're not the person handling the estate, I'd be grateful if you could pass this along to whoever is.",
  es: "No hay presión ni compromiso, y si no es el momento, lo entiendo. Si usted no es la persona que se encarga de la herencia, le agradecería que le hiciera llegar este mensaje a quien corresponda.",
};

export const OWNER_TEMPLATES = {
  "wholesale:owner": {
    track: "wholesale", kind: "owner", label: "Cash offer, as-is",
    en: { subject: "{property_short}: a cash offer, as-is{ref_subject}", body: `{greeting}

I'm genuinely excited to be writing to you about your property at {property}. {company} buys properties directly from owners, and yours is exactly the kind of property we'd love to own.

If you've thought about selling, we can make you a cash offer and buy it as-is:

- No repairs, cleaning, or clearing out
- No agent commissions, and we pay our share of the closing costs
- You choose the closing date
- We close with a title company, so everything is handled properly

${NOT_OWNER.en}

If you'd like to talk, or would like a written cash offer, reply to this email or call me at {phone}. I look forward to hearing from you.

${SIGN_OWNER.en}` },
    es: { subject: "{property_short}: una oferta al contado, en su estado actual{ref_subject}", body: `{greeting}

Me entusiasma mucho escribirle sobre su propiedad en {property}. {company} compra propiedades directamente a sus dueños, y la suya es justo el tipo de propiedad que nos encantaría tener.

Si ha pensado en vender, podemos hacerle una oferta al contado y comprarla en su estado actual:

- Sin reparaciones, limpieza ni sacar pertenencias
- Sin comisiones de agentes, y pagamos nuestra parte de los gastos de cierre
- Usted escoge la fecha de cierre
- Cerramos con una compañía de títulos, para que todo se haga correctamente

${NOT_OWNER.es}

Si desea hablar o recibir una oferta al contado por escrito, responda a este correo o llámeme al {phone}. Espero saber de usted.

${SIGN_OWNER.es}` },
  },
  "subto:owner": {
    track: "subto", kind: "owner", label: "Take over the mortgage payments",
    en: { subject: "Taking over the payments on {property_short}{ref_subject}", body: `{greeting}

I'm excited to be reaching out about your home at {property}, and about the possibility of working with you on it.

If the monthly payments, a move, or a sale that hasn't come together has you looking for a way out, {company} may be able to buy the home and take over your existing mortgage payments, keeping the loan current from closing on. Depending on the situation, we can also:

- Bring past-due payments current
- Buy the home as-is, with no repairs, showings or commissions
- Close on your timeline

The existing loan would stay in place, so before anything is signed we'd walk you through exactly how that works, in writing, with a title company handling the closing. Every situation depends on the loan; if you tell me a little about yours, I'll tell you plainly whether this is a fit.

${NOT_OWNER.en}

Reply to this email or call me at {phone}. I look forward to hearing from you.

${SIGN_OWNER.en}` },
    es: { subject: "Hacernos cargo de los pagos de {property_short}{ref_subject}", body: `{greeting}

Me entusiasma escribirle sobre su casa en {property} y sobre la posibilidad de trabajar con usted.

Si los pagos mensuales, una mudanza o una venta que no se ha dado le tienen buscando una salida, {company} quizás pueda comprar la casa y hacerse cargo de los pagos de su hipoteca actual, manteniendo el préstamo al día desde el cierre. Según la situación, también podemos:

- Poner al día los pagos atrasados
- Comprar la casa en su estado actual, sin reparaciones, visitas ni comisiones
- Cerrar cuando a usted le convenga

El préstamo existente se mantendría, así que antes de firmar cualquier cosa le explicaríamos exactamente cómo funciona, por escrito, con una compañía de títulos a cargo del cierre. Cada caso depende del préstamo; si me cuenta un poco del suyo, le diré con franqueza si esto le conviene.

${NOT_OWNER.es}

Responda a este correo o llámeme al {phone}. Espero saber de usted.

${SIGN_OWNER.es}` },
  },
  "creative:owner": {
    track: "creative", kind: "owner", label: "Monthly payments to you (seller financing)",
    en: { subject: "Options for {property_short}{ref_subject}", body: `{greeting}

I'm genuinely excited about {property} and the possibility of working together on it. {company} buys income properties and businesses that come with their real estate, and yours stood out to us.

We're not limited to an all-cash offer. Many owners prefer steady monthly payments to a single lump sum: part of the price at closing and the rest paid to you each month, secured by the property, at an agreed interest rate. That can mean:

- An agreed price, often higher than a quick cash sale, paid over time
- Reliable monthly income for you
- We take over the day-to-day running of the property
- A closing date and timeline that fit your plans

How the payments are taxed depends on your situation, so please check with your tax adviser. We can also make an all-cash offer if that's simpler.

${NOT_OWNER.en}

Reply to this email or call me at {phone}. I look forward to hearing from you.

${SIGN_OWNER.en}` },
    es: { subject: "Opciones para {property_short}{ref_subject}", body: `{greeting}

Me entusiasma mucho {property} y la posibilidad de trabajar juntos. {company} compra propiedades que generan ingresos y negocios que incluyen su inmueble, y la suya nos llamó la atención.

No nos limitamos a una oferta al contado. Muchos dueños prefieren recibir pagos mensuales fijos en lugar de una sola suma: una parte del precio al cierre y el resto pagado cada mes, garantizado con la propiedad, a una tasa de interés acordada. Eso puede significar:

- Un precio acordado, a menudo más alto que una venta rápida al contado, pagado a plazos
- Ingresos mensuales confiables para usted
- Nos encargamos del manejo diario de la propiedad
- Una fecha de cierre y unos plazos que se ajusten a sus planes

Los impuestos sobre los pagos dependen de su situación, así que consulte con su asesor de impuestos. También podemos hacer una oferta al contado si eso es más sencillo.

${NOT_OWNER.es}

Responda a este correo o llámeme al {phone}. Espero saber de usted.

${SIGN_OWNER.es}` },
  },
  "wholesale:deceased": {
    track: "wholesale", kind: "deceased", label: "Owner has passed away: cash offer, as-is",
    en: { subject: "About {property_short}{ref_subject}", body: `{greeting}

I'm sorry for your loss, and I hope you and your family are doing as well as can be at this time. I'm reaching out because I would be glad to help with the property at {property}, which public records still show {in_name}, in whatever way makes things easier for the family.

Taking care of a loved one's home can be a lot: deciding what to keep, paying the taxes and insurance, keeping up the yard, and sorting out the paperwork. If the family is considering selling, {company} buys properties as-is, for cash:

- No repairs, cleaning, or clearing out belongings
- No agent commissions, and we pay our share of the closing costs
- A closing date that works for the family, including after probate or the estate paperwork is finished
- We close with a title company that handles estate sales, so the title passes correctly

${NOT_YOU.en}

If you'd like to talk, or would like a written cash offer, reply to this email or call me at {phone}.

${SIGN.en}` },
    es: { subject: "Sobre la propiedad en {property_short}{ref_subject}", body: `{greeting}

Lamento mucho su pérdida, y espero que usted y su familia estén lo mejor posible en este momento. Le escribo porque con gusto le ayudaría con la propiedad en {property}, que según los registros públicos todavía está {in_name}, de la manera que le facilite las cosas a la familia.

Hacerse cargo de la casa de un ser querido puede ser mucho: decidir qué conservar, pagar impuestos y seguro, mantener el jardín y arreglar los papeles. Si la familia está pensando en vender, {company} compra propiedades en su estado actual y al contado:

- Sin reparaciones, limpieza ni sacar pertenencias
- Sin comisiones de agentes, y pagamos nuestra parte de los gastos de cierre
- Una fecha de cierre que le convenga a la familia, incluso después de terminar la sucesión (probate) o los trámites de la herencia
- Cerramos con una compañía de títulos que maneja ventas de herencias, para que el título se transfiera correctamente

${NOT_YOU.es}

Si desea hablar o recibir una oferta al contado por escrito, responda a este correo o llámeme al {phone}.

${SIGN.es}` },
  },
  "subto:deceased": {
    track: "subto", kind: "deceased", label: "Owner has passed away: take over the mortgage payments",
    en: { subject: "The mortgage on {property_short}{ref_subject}", body: `{greeting}

I'm sorry for your loss, and I hope you and your family are doing as well as can be at this time. I'm reaching out because I would be glad to help with the property at {property}, which public records still show {in_name}, in whatever way makes things easier for the family.

When a homeowner passes away, the mortgage, taxes and insurance keep coming due while the family decides what to do, and missed payments can lead to foreclosure. If there's still a loan on the home and the family would like to be free of those payments, we may be able to help.

{company} can buy the home and take over the existing mortgage payments, keeping the loan current so the family isn't carrying the monthly cost. Depending on the situation, we can also:

- Bring past-due payments current
- Buy the home as-is, with no repairs or clean-out
- Work with the estate's timeline, including probate

The existing loan would stay in place, so before anything is signed we'd walk through exactly how that works with you and the estate's attorney or title company. Every situation depends on the loan and the estate; if you tell me a little about where things stand, I'll tell you plainly whether this is a fit.

${NOT_YOU.en}

Reply to this email or call me at {phone}.

${SIGN.en}` },
    es: { subject: "La hipoteca de {property_short}{ref_subject}", body: `{greeting}

Lamento mucho su pérdida, y espero que usted y su familia estén lo mejor posible en este momento. Le escribo porque con gusto le ayudaría con la propiedad en {property}, que según los registros públicos todavía está {in_name}, de la manera que le facilite las cosas a la familia.

Cuando fallece el dueño de una casa, la hipoteca, los impuestos y el seguro siguen venciendo mientras la familia decide qué hacer, y los pagos atrasados pueden terminar en una ejecución hipotecaria (foreclosure). Si la casa todavía tiene un préstamo y la familia quiere librarse de esos pagos, quizás podamos ayudar.

{company} puede comprar la casa y hacerse cargo de los pagos de la hipoteca existente, manteniendo el préstamo al día para que la familia no cargue con el costo mensual. Según la situación, también podemos:

- Poner al día los pagos atrasados
- Comprar la casa en su estado actual, sin reparaciones ni limpieza
- Ajustarnos a los tiempos de la herencia, incluida la sucesión (probate)

El préstamo existente se mantendría, así que antes de firmar cualquier cosa le explicaríamos exactamente cómo funciona, a usted y al abogado de la herencia o a la compañía de títulos. Cada caso depende del préstamo y de la herencia; si me cuenta un poco cómo están las cosas, le diré con franqueza si esto le conviene.

${NOT_YOU.es}

Responda a este correo o llámeme al {phone}.

${SIGN.es}` },
  },
  "creative:deceased": {
    track: "creative", kind: "deceased", label: "Owner has passed away: monthly payments to the estate (seller financing)",
    en: { subject: "Options for {property_short}{ref_subject}", body: `{greeting}

I'm sorry for your loss, and I hope you and your family are doing as well as can be at this time. I'm reaching out because I would be glad to help with the property at {property}, which public records still show {in_name}, in whatever way makes things easier for the family.

Some families would rather receive steady monthly payments than a single lump sum, especially when a property has been part of a loved one's income. {company} buys properties on flexible terms: part of the price at closing and the rest in monthly payments to the estate or heirs, secured by the property, at an agreed interest rate. That can mean:

- An agreed price, often higher than a quick cash sale, paid over time
- Monthly income for the estate or heirs
- We buy as-is and take over the day-to-day running of the property
- A closing date that fits the estate, including probate

How the payments are taxed depends on your situation, so please check with your tax adviser or the estate's attorney about what works best for your family. We can also make an all-cash offer if that's simpler.

${NOT_YOU.en}

Reply to this email or call me at {phone}.

${SIGN.en}` },
    es: { subject: "Opciones para {property_short}{ref_subject}", body: `{greeting}

Lamento mucho su pérdida, y espero que usted y su familia estén lo mejor posible en este momento. Le escribo porque con gusto le ayudaría con la propiedad en {property}, que según los registros públicos todavía está {in_name}, de la manera que le facilite las cosas a la familia.

Algunas familias prefieren recibir pagos mensuales fijos en lugar de una sola suma, sobre todo cuando la propiedad era parte de los ingresos de su ser querido. {company} compra propiedades con términos flexibles: una parte del precio al cierre y el resto en pagos mensuales a la herencia o a los herederos, garantizados con la propiedad, a una tasa de interés acordada. Eso puede significar:

- Un precio acordado, a menudo más alto que una venta rápida al contado, pagado a plazos
- Ingresos mensuales para la herencia o los herederos
- Compramos en su estado actual y nos encargamos del manejo diario de la propiedad
- Una fecha de cierre que se ajuste a la herencia, incluida la sucesión (probate)

Los impuestos sobre los pagos dependen de su situación, así que consulte con su asesor de impuestos o con el abogado de la herencia qué le conviene más a su familia. También podemos hacer una oferta al contado si eso es más sencillo.

${NOT_YOU.es}

Responda a este correo o llámeme al {phone}.

${SIGN.es}` },
  },
};

/** Fill a template. v: {recipient, lateOwner, property, propertyShort, myName, company, phone, mailAddress, ref} */
export function renderOwnerEmail(key, lang, v) {
  const t = OWNER_TEMPLATES[key]; if (!t) return null;
  const L = lang === "es" ? "es" : "en", T = t[L];
  const first = String(v.recipient || "").trim().split(/\s+/)[0] || "";
  const late = String(v.lateOwner || "").trim();
  const company = /\b(LLC|L\.L\.C|INC|CORP|CO|COMPANY|LP|LLP|LTD|TRUST|PARTNERS|HOLDINGS|PROPERTIES|GROUP|ESTATE)\b\.?/i.test(String(v.recipient || ""));
  const greeting = company ? (L === "es" ? `A los encargados de ${String(v.recipient).trim()}:` : `To the managers of ${String(v.recipient).trim()},`)
    : first ? (L === "es" ? `Hola ${first}:` : `Hi ${first},`)
    : late ? (L === "es" ? `A la familia de ${late}:` : `To the family of ${late},`) : (L === "es" ? "Hola:" : "Hello,");
  const in_name = late ? (L === "es" ? `a nombre de ${late}` : `in the name of ${late}`) : (L === "es" ? "a nombre de su ser querido" : "in your loved one's name");
  const f = { greeting, in_name, property: v.property || (L === "es" ? "su propiedad" : "your property"), property_short: v.propertyShort || v.property || (L === "es" ? "su propiedad" : "your property"),
    my_name: v.myName || "Harvey Searcy", company: v.company || "House Lot & Land Sales Co. LLC", phone: v.phone || "214-702-1519", mail_address: v.mailAddress || "",
    ref_line: v.ref ? (L === "es" ? `Referencia: ${v.ref}\n\n` : `Reference: ${v.ref}\n\n`) : "", ref_subject: v.ref ? ` (Ref ${v.ref})` : "" };
  const fill = (s) => s.replace(/\{(\w+)\}/g, (m, k) => (k in f ? f[k] : m));
  return { subject: fill(T.subject), body: fill(T.body).replace(/\n—\n\n/, "\n—\n").replace(/\n{3,}/g, "\n\n") };
}
