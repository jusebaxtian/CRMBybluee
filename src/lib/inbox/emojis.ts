/**
 * Emojis del selector del chat (dic 2026). Lista propia y sin dependencias:
 * lo que mas se usa en ventas por WhatsApp, por categorias como en la app.
 * Todos son emojis de Unicode que se ven en Android y en iPhone.
 */

export type CategoriaDeEmojis = { clave: string; nombre: string; icono: string; emojis: string[] };

const separar = (texto: string) => [...new Intl.Segmenter("es", { granularity: "grapheme" }).segment(texto)].map((s) => s.segment).filter((s) => s.trim());

export const CATEGORIAS_DE_EMOJIS: CategoriaDeEmojis[] = [
  {
    clave: "caras",
    nombre: "Caras",
    icono: "😀",
    emojis: separar(
      "😀😃😄😁😆😅🤣😂🙂🙃😉😊😇🥰😍🤩😘😗😚😙🥲😋😛😜🤪😝🤑🤗🤭🫢🤫🤔🫡🤐🤨😐😑😶🫥😏😒🙄😬😮‍💨🤥😌😔😪🤤😴😷🤒🤕🤢🤮🥵🥶🥴😵🤯🤠🥳🥸😎🤓🧐😕🫤😟🙁😮😯😲😳🥺🥹😦😧😨😰😥😢😭😱😖😣😞😓😩😫🥱😤😡😠🤬😈👿💀🤡👻👽🤖💩😺😸😹😻😼😽🙀😿😾"
    ),
  },
  {
    clave: "gestos",
    nombre: "Gestos y personas",
    icono: "👍",
    emojis: separar(
      "👍👎👌🤌🤏✌️🤞🫰🤟🤘🤙👈👉👆👇☝️👋🤚🖐️✋🖖🫶👏🙌🤲🤝🙏✍️💪🦾👀👁️👄🫦🧠🗣️👤👥👶🧒👦👧🧑👨👩🧓👴👵🙋🙋‍♀️🙋‍♂️🙆🙅🤷🤷‍♀️🤷‍♂️🤦🤦‍♀️🤦‍♂️💁💁‍♀️🙇👨‍💻👩‍💻👨‍💼👩‍💼🧑‍🍳👷🕺💃👫👪"
    ),
  },
  {
    clave: "corazones",
    nombre: "Corazones y símbolos",
    icono: "❤️",
    emojis: separar(
      "❤️🧡💛💚💙🩵💜🤎🖤🩶🤍💔❤️‍🔥❤️‍🩹❣️💕💞💓💗💖💘💝✨⭐🌟💫🔥💥💯✅☑️✔️❌❎⚠️❗❓‼️⁉️💢💤💬💭🗯️🔔🔕📢📣🆕🆗🆓🔝🔜🔴🟠🟡🟢🔵🟣⚫⚪➡️⬅️⬆️⬇️↩️🔄➕➖✖️➗💲💱©️®️™️"
    ),
  },
  {
    clave: "celebrar",
    nombre: "Celebración",
    icono: "🎉",
    emojis: separar("🎉🎊🥳🎈🎁🎀🎂🍰🧁🥂🍾🏆🥇🥈🥉🏅🎖️🎯🎄🎅🤶⛄❄️🎆🎇🧨🪅🎃🕯️🌹💐🌸🌺🌻🌷"),
  },
  {
    clave: "negocio",
    nombre: "Negocio y objetos",
    icono: "💼",
    emojis: separar(
      "💼💰💵💸💳🧾🏦📈📉📊📌📍📎🖇️📝✏️🖊️📄📃📑📅📆🗓️⏰⏱️⌛⏳📞☎️📱💻🖥️⌨️🖨️📷📸🎥📹🎙️🎧📦📫📬📮🚚🛵🚗✈️🏠🏢🏪🛒🛍️🏷️🔑🔒🔓🔗🧰🔧🔨⚙️💡🔋🔌📚🎓"
    ),
  },
  {
    clave: "comida",
    nombre: "Comida",
    icono: "🍔",
    emojis: separar("🍎🍌🍓🍇🍉🍍🥭🍑🥑🍅🌽🥕🌶️🍞🥐🧀🥚🍳🥓🥩🍗🍖🌭🍔🍟🍕🌮🌯🥗🍝🍜🍣🍱🍤🍦🍩🍪🍫🍬☕🍵🧃🥤🧋🍺🍷🍹"),
  },
  {
    clave: "naturaleza",
    nombre: "Animales y naturaleza",
    icono: "🐶",
    emojis: separar("🐶🐱🐭🐹🐰🦊🐻🐼🐨🐯🦁🐮🐷🐸🐵🙈🙉🙊🐔🐧🐦🦄🐝🦋🐢🐍🐬🐳🐠🌳🌴🌵🍀🌿🍁☀️🌤️⛅🌧️⛈️🌈🌙⚡💧🌊🌎"),
  },
];

/** Las 6 reacciones rapidas, las mismas que ofrece WhatsApp. */
export const REACCIONES_RAPIDAS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

const CLAVE_RECIENTES = "chat-emojis-recientes";
const MAXIMO_RECIENTES = 24;

export function leerRecientes(): string[] {
  try {
    const crudo = typeof window !== "undefined" ? window.localStorage.getItem(CLAVE_RECIENTES) : null;
    const lista = crudo ? (JSON.parse(crudo) as unknown) : [];
    return Array.isArray(lista) ? lista.filter((e): e is string => typeof e === "string").slice(0, MAXIMO_RECIENTES) : [];
  } catch {
    return [];
  }
}

/** Pone el emoji primero en los recientes y devuelve la lista nueva. */
export function guardarReciente(emoji: string): string[] {
  const lista = [emoji, ...leerRecientes().filter((e) => e !== emoji)].slice(0, MAXIMO_RECIENTES);
  try {
    window.localStorage.setItem(CLAVE_RECIENTES, JSON.stringify(lista));
  } catch {
    // Navegacion privada o sin espacio: los recientes simplemente no se guardan.
  }
  return lista;
}
