import en from "./json/en.json" with { type: "json" };
import es from "./json/es.json" with { type: "json" };

// Keys live under "topojsRedsys" so they never collide with the dashboard's or other plugins'.
export default {
  en: { translation: en },
  es: { translation: es },
};
