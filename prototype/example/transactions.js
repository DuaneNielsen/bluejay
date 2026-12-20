// One sample minute, slowest first. The middle of seven loads is the chart median.
const pages = [
  ["checkout", 18, 1.45], ["catalog", 35, 1.24], ["cart", 42, 1.09],
  ["products", 5, 1], ["orders", 26, .82], ["search", 53, .61], ["account", 10, .43],
];
export const routes = pages.map((_, i) => "load-" + (i + 1));

export function peakMinute(samples) {
  const value = Math.max(...samples);
  const fraction = samples.indexOf(value) / (samples.length - 1);
  const minute = Math.floor(fraction * 60);
  const time = minute === 60 ? "13:00" : "12:" + String(minute).padStart(2, "0");
  const loads = pages.map(([path, second, factor], i) => ({
    id: routes[i], path, time: time + ":" + String(second).padStart(2, "0"),
    ms: Math.round(value * factor * 1000),
  }));
  return {value, fraction, time, loads};
}

// Simulated query strings for the page and its corresponding API call.
const queries = {
  checkout: ["cart_id=4821&step=shipping", "cart_id=4821&include=totals"],
  catalog: ["category=shoes", "category=shoes&page=1"],
  cart: ["cart_id=4821", "cart_id=4821&include=items"],
  products: ["sku=R72", "sku=R72&include=stock"],
  orders: ["status=shipped", "status=shipped&limit=20"],
  search: ["q=running+shoes", "q=running+shoes&sort=price"],
  account: ["tab=profile", "fields=name%2Clocale"],
};

// The HTML starts the load. Static assets overlap, then the API response
// supplies the URL of the final image. All offsets are relative to navigation.
export function requests({ms, path}) {
  const [pageQuery, apiQuery] = queries[path];
  const apiStart = Math.round(ms * .19);
  const imageStart = Math.round(ms * .88);
  return [
    ["document", "/" + path, 200, 0, Math.round(ms * .09), pageQuery],
    ["css", "/style.css", 304, Math.round(ms * .09), 68],
    ["script", "/app.js", 200, Math.round(ms * .09), Math.round(ms * .10)],
    ["api", "/api/" + path, 200, apiStart, imageStart - apiStart, apiQuery],
    ["image", "/hero.webp", 200, imageStart, ms - imageStart, "width=960&quality=80"],
  ];
}

export const drillTour = {
  mode: "tour", title: "Investigate the peak",
  steps: [
    {page: "overview", selected: "peak", label: "This spike is the slowest minute. Seven page loads make up its median."},
    {page: "transactions", selected: routes[0], label: "Checkout was the slowest page load. The fourth row shows the median for comparison."},
    {page: routes[0], selected: "api", label: "The checkout API took 69% of the load. Its response finished just before the image request started."},
  ],
};
