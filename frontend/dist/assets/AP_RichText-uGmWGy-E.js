import{v as i,j as e,r as c,f as _}from"./index-DmgXJLia.js";import{P as k,f as g}from"./AP_Attachments-BoWj3cPX.js";import{L as M}from"./list-C8wfzzuJ.js";/**
 * @license lucide-react v1.49.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const x={name:"bold",size:24,node:[["path",{d:"M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8",key:"mg9rjx"}]]};x.node;const N=i(x);/**
 * @license lucide-react v1.49.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const m={name:"italic",size:24,node:[["line",{x1:"19",x2:"10",y1:"4",y2:"4",key:"15jd3p"}],["line",{x1:"14",x2:"5",y1:"20",y2:"20",key:"bu0au3"}],["line",{x1:"15",x2:"9",y1:"4",y2:"20",key:"uljnxc"}]]};m.node;const z=i(m);/**
 * @license lucide-react v1.49.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const p={name:"list-ordered",size:24,node:[["path",{d:"M11 5h10",key:"1cz7ny"}],["path",{d:"M11 12h10",key:"1438ji"}],["path",{d:"M11 19h10",key:"11t30w"}],["path",{d:"M4 4h1v5",key:"10yrso"}],["path",{d:"M4 9h2",key:"r1h2o0"}],["path",{d:"M6.5 20H3.4c0-1 2.6-1.925 2.6-3.5a1.5 1.5 0 0 0-2.6-1.02",key:"xtkcd5"}]]};p.node;const w=i(p);/**
 * @license lucide-react v1.49.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const u={name:"send",size:24,node:[["path",{d:"M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z",key:"1ffxy3"}],["path",{d:"m21.854 2.147-10.94 10.939",key:"12cjpa"}]]};u.node;const T=i(u);/**
 * @license lucide-react v1.49.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const h={name:"underline",size:24,node:[["path",{d:"M6 4v6a6 6 0 0 0 12 0V4",key:"9kb039"}],["line",{x1:"4",x2:"20",y1:"20",y2:"20",key:"nun2al"}]]};h.node;const L=i(h);function $({body:t,className:a}){return/<\/?[a-z][\s\S]*>/i.test(t)?e.jsx("div",{className:`ap-letter text-sm text-slate-700 ${a??""}`,dangerouslySetInnerHTML:{__html:t}}):e.jsx("p",{className:a??"text-sm whitespace-pre-wrap text-slate-700",children:t})}function B({files:t,urlFor:a}){return t.length===0?null:e.jsx("ul",{className:"mt-2 flex flex-wrap gap-2",children:t.map(n=>e.jsx("li",{children:e.jsxs("a",{href:a(n.id),target:"_blank",rel:"noreferrer",className:"inline-flex max-w-full items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:border-brand-300 hover:text-brand-700",children:[e.jsx(k,{className:"size-3.5 shrink-0 text-slate-400"}),e.jsx("span",{className:"truncate",children:n.filename}),e.jsx("span",{className:"shrink-0 text-slate-400",children:g(n.size)})]})},n.id))})}function E({value:t,onChange:a,placeholder:n,rows:b=3,ariaLabel:y}){const o=c.useRef(null);c.useEffect(()=>{const s=o.current;s&&s.innerHTML!==t&&(s.innerHTML=t)},[t]);const j=s=>{var l,d;(l=o.current)==null||l.focus(),document.execCommand(s),a(((d=o.current)==null?void 0:d.innerHTML)??"")},r=({command:s,label:l,children:d})=>e.jsx("button",{type:"button",onMouseDown:f=>{f.preventDefault(),j(s)},className:"rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800","aria-label":l,title:l,children:d});return e.jsxs("div",{className:"rounded-lg border border-slate-300 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/20",children:[e.jsxs("div",{className:"flex items-center gap-0.5 border-b border-slate-200 px-1.5 py-1",children:[e.jsx(r,{command:"bold",label:"Bold",children:e.jsx(N,{className:"size-4"})}),e.jsx(r,{command:"italic",label:"Italic",children:e.jsx(z,{className:"size-4"})}),e.jsx(r,{command:"underline",label:"Underline",children:e.jsx(L,{className:"size-4"})}),e.jsx("span",{className:"mx-1 h-4 w-px bg-slate-200"}),e.jsx(r,{command:"insertUnorderedList",label:"Bulleted list",children:e.jsx(M,{className:"size-4"})}),e.jsx(r,{command:"insertOrderedList",label:"Numbered list",children:e.jsx(w,{className:"size-4"})})]}),e.jsx("div",{ref:o,contentEditable:!0,suppressContentEditableWarning:!0,role:"textbox","aria-multiline":"true","aria-label":y,"data-placeholder":n,onInput:s=>a(s.target.innerHTML),className:_("ap-rich w-full px-3 py-2 text-sm text-slate-900 outline-none","[&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-5 [&_ol]:pl-5 [&_p]:my-1"),style:{minHeight:`${b*1.5+1}rem`}})]})}export{$ as A,T as S,B as a,E as b};
