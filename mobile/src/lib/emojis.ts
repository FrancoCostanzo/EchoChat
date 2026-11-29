import AsyncStorage from "@react-native-async-storage/async-storage";

export type EmojiCategoryId =
  | "recents"
  | "smileys"
  | "gestures"
  | "hearts"
  | "work"
  | "celebration"
  | "food"
  | "symbols";

export interface EmojiEntry {
  emoji: string;
  /** Palabras clave de búsqueda en es/en/pt (minúsculas). */
  k: string;
}

export interface EmojiCategory {
  id: Exclude<EmojiCategoryId, "recents">;
  icon: string;
  items: EmojiEntry[];
}

const RECENTS_KEY = "echochat_recent_emojis";
const MAX_RECENTS = 16;

export const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: "smileys",
    icon: "😀",
    items: [
      { emoji: "😀", k: "feliz sonrisa happy smile grin alegre" },
      { emoji: "😃", k: "feliz contento smile joy alegre" },
      { emoji: "😄", k: "risa feliz laugh happy" },
      { emoji: "😁", k: "dientes sonrisa grin beam" },
      { emoji: "😆", k: "risa jaja haha xd laugh" },
      { emoji: "😅", k: "sudor alivio sweat nervous phew" },
      { emoji: "🤣", k: "carcajada rofl lol jaja risas" },
      { emoji: "😂", k: "llorar risa lol jaja tear joy" },
      { emoji: "🙂", k: "leve sonrisa slight smile ok" },
      { emoji: "🙃", k: "al reves upside down sarcasmo" },
      { emoji: "😉", k: "guino wink complicidad" },
      { emoji: "😊", k: "sonrojado feliz blush warm" },
      { emoji: "😇", k: "angel inocente halo santo" },
      { emoji: "🥰", k: "enamorado corazones love adore" },
      { emoji: "😍", k: "ojos corazon love amor encanta" },
      { emoji: "🤩", k: "estrellas asombro star struck wow" },
      { emoji: "😘", k: "beso kiss amor love" },
      { emoji: "😋", k: "rico delicioso yum tasty" },
      { emoji: "😜", k: "lengua broma wink tongue loco" },
      { emoji: "🤪", k: "loco zany crazy divertido" },
      { emoji: "🤨", k: "duda sospecha eyebrow hmm" },
      { emoji: "🧐", k: "monoculo investigar inspect" },
      { emoji: "🤓", k: "nerd lentes geek estudio" },
      { emoji: "😎", k: "gafas cool genial fachero" },
      { emoji: "🥳", k: "fiesta cumple party celebrate" },
      { emoji: "😏", k: "picaro smirk confianza" },
      { emoji: "😒", k: "aburrido molesto unamused" },
      { emoji: "😞", k: "triste decepcionado sad disappointed" },
      { emoji: "😔", k: "pensativo triste pensive" },
      { emoji: "😟", k: "preocupado worried" },
      { emoji: "😕", k: "confundido confused" },
      { emoji: "🙁", k: "triste frown" },
      { emoji: "😣", k: "esfuerzo frustrado persevere" },
      { emoji: "😖", k: "confundido frustrado confounded" },
      { emoji: "😫", k: "cansado agotado tired" },
      { emoji: "😩", k: "agotado weary" },
      { emoji: "🥺", k: "por favor tierno pleading cute" },
      { emoji: "😢", k: "llorar triste cry sad lagrima" },
      { emoji: "😭", k: "llanto fuerte sob cry" },
      { emoji: "😤", k: "enojado triunfo huff steam" },
      { emoji: "😠", k: "enojado molesto angry mad" },
      { emoji: "😡", k: "furioso rabia rage angry" },
      { emoji: "🤯", k: "cabeza explota mind blown wow" },
      { emoji: "😳", k: "sonrojado verguenza flushed" },
      { emoji: "🥵", k: "calor hot sweat" },
      { emoji: "🥶", k: "frio congelado cold freezing" },
      { emoji: "😱", k: "miedo susto scream shock" },
      { emoji: "😨", k: "asustado fearful" },
      { emoji: "😰", k: "ansioso sudor anxious" },
      { emoji: "🤔", k: "pensando duda thinking hmm" },
      { emoji: "🫣", k: "espiar timido peek" },
      { emoji: "🤭", k: "ups risa secreta oops giggle" },
      { emoji: "🤫", k: "silencio secreto shh quiet" },
      { emoji: "🫡", k: "saludo militar si senor salute ok" },
      { emoji: "😐", k: "serio neutral poker" },
      { emoji: "😑", k: "sin expresion expressionless" },
      { emoji: "😶", k: "sin palabras mute silent" },
      { emoji: "🙄", k: "ojos arriba eye roll obvio" },
      { emoji: "😬", k: "mueca incomodo grimace awkward" },
      { emoji: "😮", k: "sorpresa wow open mouth" },
      { emoji: "😲", k: "asombrado astonished" },
      { emoji: "🥱", k: "bostezo sueno yawn sleepy" },
      { emoji: "😴", k: "dormido zzz sleep" },
      { emoji: "🤒", k: "enfermo fiebre sick" },
      { emoji: "🤕", k: "herido venda hurt" },
      { emoji: "🤢", k: "asco nauseated" },
      { emoji: "🤧", k: "estornudo resfriado sneeze" },
      { emoji: "😵‍💫", k: "mareado dizzy spiral" },
      { emoji: "🤠", k: "vaquero cowboy" },
      { emoji: "🤡", k: "payaso clown" },
      { emoji: "👻", k: "fantasma ghost boo" },
      { emoji: "💀", k: "calavera muerto skull dead" },
      { emoji: "🤖", k: "robot bot ia ai" },
    ],
  },
  {
    id: "gestures",
    icon: "👍",
    items: [
      { emoji: "👍", k: "pulgar arriba ok si bien like thumbs up" },
      { emoji: "👎", k: "pulgar abajo no mal dislike thumbs down" },
      { emoji: "👏", k: "aplausos bravo clap congrats" },
      { emoji: "🙌", k: "manos arriba festejo yay praise" },
      { emoji: "🫶", k: "corazon manos amor heart hands" },
      { emoji: "🤝", k: "apreton trato acuerdo handshake deal" },
      { emoji: "🙏", k: "gracias por favor pray thanks please" },
      { emoji: "👌", k: "perfecto ok genial" },
      { emoji: "✌️", k: "paz victoria peace victory" },
      { emoji: "🤞", k: "dedos cruzados suerte fingers crossed luck" },
      { emoji: "🤟", k: "te quiero rock love you" },
      { emoji: "🤘", k: "rock metal" },
      { emoji: "🤙", k: "llamar shaka call me" },
      { emoji: "👋", k: "hola chau saludo wave hello bye" },
      { emoji: "🤚", k: "alto parar stop hand" },
      { emoji: "✋", k: "mano alto high five" },
      { emoji: "💪", k: "fuerza musculo strong power gym" },
      { emoji: "☝️", k: "uno arriba detalle point up" },
      { emoji: "👆", k: "arriba point up" },
      { emoji: "👇", k: "abajo point down" },
      { emoji: "👈", k: "izquierda point left" },
      { emoji: "👉", k: "derecha point right" },
      { emoji: "✊", k: "puno fuerza fist" },
      { emoji: "👊", k: "puno choque bump fist" },
      { emoji: "✍️", k: "escribir firmar write" },
      { emoji: "👀", k: "ojos mirando ver eyes look" },
      { emoji: "🧠", k: "cerebro idea pensar brain smart" },
      { emoji: "🤦", k: "facepalm no puede ser" },
      { emoji: "🤷", k: "no se encoger hombros shrug dunno" },
    ],
  },
  {
    id: "hearts",
    icon: "❤️",
    items: [
      { emoji: "❤️", k: "corazon rojo amor love heart" },
      { emoji: "🧡", k: "corazon naranja orange heart" },
      { emoji: "💛", k: "corazon amarillo yellow heart" },
      { emoji: "💚", k: "corazon verde green heart" },
      { emoji: "💙", k: "corazon azul blue heart" },
      { emoji: "💜", k: "corazon violeta purple heart" },
      { emoji: "🖤", k: "corazon negro black heart" },
      { emoji: "🤍", k: "corazon blanco white heart" },
      { emoji: "🩷", k: "corazon rosa pink heart" },
      { emoji: "🩵", k: "corazon celeste light blue heart" },
      { emoji: "❤️‍🔥", k: "corazon fuego pasion fire heart" },
      { emoji: "💔", k: "corazon roto broken heart" },
      { emoji: "💕", k: "dos corazones two hearts" },
      { emoji: "💖", k: "corazon brillo sparkling heart" },
      { emoji: "💯", k: "cien perfecto 100" },
      { emoji: "🔥", k: "fuego genial hot fire lit" },
      { emoji: "✨", k: "brillos magia sparkles magic" },
      { emoji: "⭐", k: "estrella star favorito" },
      { emoji: "🌟", k: "estrella brillante glow star" },
      { emoji: "💫", k: "estrella fugaz dizzy star" },
      { emoji: "⚡", k: "rayo rapido energia zap bolt fast" },
      { emoji: "💥", k: "explosion boom crash" },
    ],
  },
  {
    id: "work",
    icon: "💻",
    items: [
      { emoji: "💻", k: "laptop computadora codigo work dev" },
      { emoji: "🖥️", k: "monitor escritorio desktop pc" },
      { emoji: "📱", k: "celular telefono mobile phone" },
      { emoji: "⌨️", k: "teclado keyboard" },
      { emoji: "🐛", k: "bug error bicho debug" },
      { emoji: "🔧", k: "llave fix arreglar herramienta tool" },
      { emoji: "⚙️", k: "engranaje configuracion settings gear" },
      { emoji: "🛠️", k: "herramientas mantenimiento tools" },
      { emoji: "🚀", k: "cohete deploy lanzamiento rocket launch" },
      { emoji: "📦", k: "paquete release caja package build" },
      { emoji: "🔒", k: "candado seguridad lock security" },
      { emoji: "🔑", k: "llave acceso key password" },
      { emoji: "📊", k: "grafico estadisticas chart metrics" },
      { emoji: "📈", k: "subida crecimiento chart up" },
      { emoji: "📉", k: "bajada chart down" },
      { emoji: "📝", k: "nota escribir memo doc" },
      { emoji: "📋", k: "portapapeles lista clipboard checklist" },
      { emoji: "📌", k: "pin fijar chincheta" },
      { emoji: "📎", k: "clip adjunto paperclip attach" },
      { emoji: "📁", k: "carpeta folder archivo" },
      { emoji: "📅", k: "calendario fecha reunion calendar meeting" },
      { emoji: "⏰", k: "alarma hora recordatorio clock reminder" },
      { emoji: "⏳", k: "reloj arena espera hourglass wait" },
      { emoji: "💡", k: "idea lamparita tip bulb" },
      { emoji: "📣", k: "megafono anuncio difusion megaphone" },
      { emoji: "📧", k: "correo email mail" },
      { emoji: "📞", k: "llamada telefono call phone" },
      { emoji: "💬", k: "mensaje chat burbuja speech" },
      { emoji: "🔍", k: "lupa buscar search find" },
      { emoji: "🏢", k: "oficina empresa edificio office" },
    ],
  },
  {
    id: "celebration",
    icon: "🎉",
    items: [
      { emoji: "🎉", k: "fiesta confeti celebracion party tada" },
      { emoji: "🎊", k: "confeti festejo celebration" },
      { emoji: "🎈", k: "globo cumple balloon" },
      { emoji: "🎂", k: "torta cumpleanos cake birthday" },
      { emoji: "🎁", k: "regalo gift present" },
      { emoji: "🏆", k: "trofeo ganador premio trophy win" },
      { emoji: "🥇", k: "medalla oro primero gold medal" },
      { emoji: "🎯", k: "objetivo blanco meta target goal" },
      { emoji: "🎵", k: "musica nota music" },
      { emoji: "🎧", k: "auriculares musica headphones" },
      { emoji: "🎮", k: "juego joystick game play" },
      { emoji: "⚽", k: "futbol pelota soccer football" },
      { emoji: "🏀", k: "basquet basketball" },
      { emoji: "🎬", k: "pelicula cine video movie" },
      { emoji: "📸", k: "camara foto photo" },
      { emoji: "✈️", k: "avion viaje vacaciones flight travel" },
      { emoji: "🏖️", k: "playa vacaciones beach vacation" },
      { emoji: "🌈", k: "arcoiris rainbow" },
      { emoji: "☀️", k: "sol dia buen tiempo sun" },
      { emoji: "🌙", k: "luna noche moon night" },
    ],
  },
  {
    id: "food",
    icon: "☕",
    items: [
      { emoji: "☕", k: "cafe desayuno coffee break" },
      { emoji: "🧉", k: "mate yerba argentina uruguay" },
      { emoji: "🍵", k: "te tea" },
      { emoji: "🍺", k: "cerveza birra beer" },
      { emoji: "🍻", k: "brindis cervezas cheers" },
      { emoji: "🥂", k: "brindis copas champagne cheers" },
      { emoji: "🍷", k: "vino wine" },
      { emoji: "🍕", k: "pizza comida" },
      { emoji: "🍔", k: "hamburguesa burger" },
      { emoji: "🍟", k: "papas fritas fries" },
      { emoji: "🌮", k: "taco" },
      { emoji: "🍣", k: "sushi" },
      { emoji: "🥗", k: "ensalada salad" },
      { emoji: "🥐", k: "medialuna croissant factura" },
      { emoji: "🍩", k: "dona donut" },
      { emoji: "🍪", k: "galleta cookie" },
      { emoji: "🍫", k: "chocolate" },
      { emoji: "🍦", k: "helado ice cream" },
      { emoji: "🍎", k: "manzana fruta apple" },
      { emoji: "🥑", k: "palta aguacate avocado" },
    ],
  },
  {
    id: "symbols",
    icon: "✅",
    items: [
      { emoji: "✅", k: "check listo ok hecho done yes" },
      { emoji: "❌", k: "cruz no error cancelar cross wrong" },
      { emoji: "⚠️", k: "alerta advertencia cuidado warning" },
      { emoji: "❗", k: "exclamacion importante alert" },
      { emoji: "❓", k: "pregunta duda question" },
      { emoji: "ℹ️", k: "info informacion" },
      { emoji: "🆕", k: "nuevo new feat" },
      { emoji: "🆗", k: "ok listo" },
      { emoji: "🔴", k: "rojo circulo red dot" },
      { emoji: "🟠", k: "naranja circulo orange dot" },
      { emoji: "🟡", k: "amarillo circulo yellow dot" },
      { emoji: "🟢", k: "verde circulo online green dot" },
      { emoji: "🔵", k: "azul circulo blue dot" },
      { emoji: "🟣", k: "violeta circulo purple dot" },
      { emoji: "➡️", k: "flecha derecha arrow right" },
      { emoji: "⬅️", k: "flecha izquierda arrow left" },
      { emoji: "⬆️", k: "flecha arriba arrow up" },
      { emoji: "⬇️", k: "flecha abajo arrow down" },
      { emoji: "🔄", k: "recargar actualizar sync refresh" },
      { emoji: "🏁", k: "meta fin bandera finish" },
    ],
  },
];

export const ALL_EMOJIS: EmojiEntry[] = EMOJI_CATEGORIES.flatMap((c) => c.items);

export async function loadRecentEmojis(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(RECENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string").slice(0, MAX_RECENTS) : [];
  } catch {
    return [];
  }
}

export async function recordRecentEmoji(emoji: string): Promise<string[]> {
  const prev = await loadRecentEmojis();
  const next = [emoji, ...prev.filter((e) => e !== emoji)].slice(0, MAX_RECENTS);
  try {
    await AsyncStorage.setItem(RECENTS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}
