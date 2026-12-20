// Only fixed event names, application IDs, durations and counts cross this
// boundary. No URLs, element content, error messages or account identifiers.
// Delivery requires an explicit same-origin trace endpoint.
export function experience(app, apiRoutes={}) {
  const path = document.querySelector('meta[name="bluejay-metrics"]')?.content;
  if (path!=="/otlp/v1/traces") return {stop(){},onboarding(){},question(){},questionsLoad(){}};
  const queue = [];
  function flush() {
    if (!queue.length) return;
    const id = bytes=>Array.from(crypto.getRandomValues(new Uint8Array(bytes)),v=>v.toString(16).padStart(2,"0")).join("");
    const spans = queue.splice(0).map(({metric,time,value,attributes,route})=>({
      traceId:id(16),spanId:id(8),name:"bluejay."+metric,kind:1,
      startTimeUnixNano:String(time-(metric.endsWith("_ms")?value:0))+"000000",
      endTimeUnixNano:String(time)+"000000",
      attributes:attributes ?? [{key:metric.endsWith("_ms")?"duration_ms":"count",value:{doubleValue:value}},
        ...(route ? [{key:"route",value:{stringValue:route}}] : [])]
    }));
    const resource = {attributes:[{key:"service.name",value:{stringValue:app}}]};
    const body = JSON.stringify({resourceSpans:[{resource,scopeSpans:[{scope:{name:"bluejay"},spans}]}]});
    fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body,
      credentials:"omit",referrerPolicy:"no-referrer",redirect:"error",keepalive:true}).catch(()=>{});
  }
  const timer=setInterval(flush,15000);
  const lifetime = new AbortController();
  const observers = [];
  function record(metric,value=1,route) {
    if (!Number.isFinite(value)) return;
    if (queue.length<60) queue.push({time:Date.now(),metric,value:Math.round(value),route});
  }
  const listen = (event,fn)=>window.addEventListener(event,fn,{signal:lifetime.signal});
  listen("pagehide",flush);
  listen("error",()=>record("script_error"));
  listen("unhandledrejection",()=>record("promise_rejection"));
  listen("offline",()=>record("offline"));
  const supported = window.PerformanceObserver?.supportedEntryTypes || [];
  const observe = (type,consume)=>{
    if (!supported.includes(type)) return;
    const observer = new PerformanceObserver(entries=>entries.getEntries().forEach(consume));
    observer.observe({type,buffered:true});
    observers.push(observer);
  };
  observe("navigation",e=>record("first_byte_ms",e.responseStart));
  observe("paint",e=>{ if (e.name==="first-contentful-paint") record("first_contentful_paint_ms",e.startTime); });
  observe("largest-contentful-paint",e=>record("largest_paint_candidate_ms",e.startTime));
  observe("event",e=>{ if (e.interactionId) record("slow_interaction_ms",e.duration); });
  const routes=Object.entries(apiRoutes);
  observe("resource",e=>{
    if (e.name===location.origin+path || !e.name.startsWith(location.origin+"/api/") || e.name.startsWith(location.origin+"/api/v1/events")) return;
    // Export only a configured label, never a request path or a captured ID.
    const pathname=new URL(e.name).pathname;
    const route=routes.length ? routes.find(([,pattern])=>pattern.test(pathname))?.[0] ?? "other" : undefined;
    record("api_ms",e.duration,route);
    if (e.responseStatus>=500) record("api_server_error",1,route);
  });
  function onboarding(step,method) {
    if(!["visit","prediction","signin_start","setup","install_copy"].includes(step)) return;
    const attributes=[{key:"step",value:{stringValue:step}}];
    if(step==="install_copy" && ["plugin","mcp"].includes(method))
      attributes.push({key:"method",value:{stringValue:method}});
    queue.push({metric:"onboarding."+step,time:Date.now(),attributes});
    flush();
  }
  function question(id,value) {
    if(!/^Q[1-9][0-9]{0,5}$/.test(id) || !Number.isSafeInteger(value) || value<0) return;
    const attributes=[{key:"question_id",value:{stringValue:id}}];
    if(value) attributes.push({key:"duration_ms",value:{doubleValue:value}});
    queue.push({metric:value?"question.active_ms":"question.open",time:Date.now(),value,attributes});
    if(document.hidden || queue.length>=60) flush();
  }
  function questionsLoad(route,outcome,duration) {
    if (!["index","detail"].includes(route) || !["ready","failure","timeout"].includes(outcome)) return;
    // A detail view can issue more than a full batch of score requests.
    if (queue.length>=60) flush();
    if (outcome==="ready") record("questions_ready_ms",duration,route);
    else record("questions_"+outcome,1,route);
    flush();
  }
  return {question,questionsLoad,onboarding,stop(){clearInterval(timer); lifetime.abort(); observers.forEach(o=>o.disconnect());}};
}
