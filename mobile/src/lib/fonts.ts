/**
 * Las mismas fuentes que la web (frontend/index.html las pide a Fontshare):
 * Satoshi para la UI y Clash Display para títulos. Se cargan en runtime desde
 * el mismo CDN; si no hay red, la app sigue con la fuente del sistema.
 *
 * Los nombres tienen que coincidir con `--font-*` en global.css.
 */
const CDN = "https://cdn.fontshare.com/wf";

export const APP_FONTS = {
  "Satoshi-Regular": `${CDN}/TTX2Z3BF3P6Y5BQT3IV2VNOK6FL22KUT/7QYRJOI3JIMYHGY6CH7SOIFRQLZOLNJ6/KFIAZD4RUMEZIYV6FQ3T3GP5PDBDB6JY.ttf`,
  "Satoshi-Medium": `${CDN}/P2LQKHE6KA6ZP4AAGN72KDWMHH6ZH3TA/ZC32TK2P7FPS5GFTL46EU6KQJA24ZYDB/7AHDUZ4A7LFLVFUIFSARGIWCRQJHISQP.ttf`,
  "Satoshi-Bold": `${CDN}/LAFFD4SDUCDVQEXFPDC7C53EQ4ZELWQI/PXCT3G6LO6ICM5I3NTYENYPWJAECAWDD/GHM6WVH6MILNYOOCXHXB5GTSGNTMGXZR.ttf`,
  "ClashDisplay-Medium": `${CDN}/2GQIT54GKQY3JRFTSHS4ARTRNRQISSAA/3CIP5EBHRRHE5FVQU3VFROPUERNDSTDF/JTSL5QESUXATU47LCPUNHZQBDDIWDOSW.ttf`,
  "ClashDisplay-Semibold": `${CDN}/FPDAZ2S6SW4QMSRIIKNNGTPM6VIXYMKO/5HNPQ453FRLIQWV2FNOBUU3FKTDZQVSG/Z3MGHFHX6DCTLQ55LJYRJ5MDCZPMFZU6.ttf`,
} as const;
