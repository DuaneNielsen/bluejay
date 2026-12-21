import { createApp, nextTick, ref } from "vue";
import { viewer } from "@bluejay/viewer.ts";
import metric from "./metric.json";
import { routes, drillTour } from "./transactions.js";
import config from "./viewer.json";
import App from "./App.vue";
import "@bluejay/viewer.css";
import "./style.css";

const page = ref("overview");
createApp(App, { page }).mount("#app");
const pages = metric.stations ? [...config.pages, "transactions", ...routes] : config.pages;
viewer(config.name, pages, async name => {
  page.value = name;
  await nextTick();
}, metric.stations ? drillTour : config.tour);
