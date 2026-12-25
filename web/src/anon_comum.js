(function() {
 "use strict";
 if (window.AnonComum) return;
 var eu = document.currentScript && document.currentScript.src;
 var RAIZ = eu ? eu.replace(/_anonimizador\/[^\/]*$/, "") : location.origin + "/";
 var V = "?v=1711nomes1";
 var CDN = {
  pdf: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
  pdfw: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
  zip: "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js",
  jspdf: "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"
 };
 var carregados = {};
 var EMB = {};
 EMB[CDN.pdf] = "pdfjsLib";
 EMB[CDN.zip] = "JSZip";
 EMB[CDN.jspdf] = "jspdf";
 function script(url) {
  if (EMB[url] && window[EMB[url]]) return Promise.resolve();
  if (carregados[url]) return carregados[url];
  carregados[url] = new Promise(function(ok, erro) {
   var s = document.createElement("script");
   s.src = url;
   s.onload = function() {
    ok();
   };
   s.onerror = function() {
    delete carregados[url];
    erro(new Error("não consegui carregar " + url.split("/").pop() + " (sem internet?)"));
   };
   document.head.appendChild(s);
  });
  return carregados[url];
 }
 var urlTrabPdf = null;
 function trabalhadorPdf() {
  if (urlTrabPdf) return urlTrabPdf;
  var b64 = document.getElementById("emb-pdf-worker").textContent.replace(/\s+/g, ""), bin = atob(b64), u = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return urlTrabPdf = URL.createObjectURL(new Blob([ u ], {
   type: "text/javascript"
  }));
 }
 function pdfjs() {
  return script(CDN.pdf).then(function() {
   if (window.pdfjsLib && !pdfjsLib.GlobalWorkerOptions.workerSrc) pdfjsLib.GlobalWorkerOptions.workerSrc = trabalhadorPdf();
   return window.pdfjsLib;
  });
 }
 function tipo(f) {
  var n = String(f && f.name || "").toLowerCase();
  if (/\.pdf$/.test(n) || f.type === "application/pdf") return "pdf";
  if (/\.docx$/.test(n)) return "docx";
  if (/\.(txt|md|csv|json|html?)$/.test(n) || /^text\//.test(f.type || "")) return "txt";
  return "";
 }
 function lerPdf(f, progresso) {
  return Promise.all([ pdfjs(), f.arrayBuffer() ]).then(function(r) {
   return r[0].getDocument({
    data: new Uint8Array(r[1])
   }).promise;
  }).then(function(doc) {
   var txt = "", itens = [], vazias = 0, p = 0;
   function pagina() {
    p++;
    if (p > doc.numPages) return doc.getMetadata().catch(function() {
     return {};
    }).then(function(md) {
     var info = md && md.info || {};
     return {
      tipo: "pdf",
      texto: txt,
      doc: doc,
      itens: itens,
      paginas: doc.numPages,
      vazias: vazias,
      meta: {
       title: info.Title || "",
       author: info.Author || "",
       subject: info.Subject || "",
       keywords: info.Keywords || ""
      }
     };
    });
    if (progresso) progresso("lendo a página " + p + " de " + doc.numPages);
    return doc.getPage(p).then(function(pg) {
     return pg.getTextContent();
    }).then(function(tc) {
     if (p > 1) txt += "\n\n";
     txt += "[página " + p + "]\n";
     var ant = null, tem = false;
     tc.items.forEach(function(it) {
      if (typeof it.str !== "string") return;
      if (it.str) {
       if (ant && !/\s$/.test(txt) && !/^\s/.test(it.str)) {
        var xa = ant.transform[4] + ant.width, xb = it.transform[4], mesma = Math.abs(ant.transform[5] - it.transform[5]) < 2;
        if (!mesma) txt += "\n"; else if (xb - xa > Math.max(1, (ant.height || 8) * .15)) txt += " ";
       }
       itens.push({
        p: p,
        ini: txt.length,
        fim: txt.length + it.str.length,
        it: it
       });
       txt += it.str;
       tem = true;
       ant = it;
      }
      if (it.hasEOL) {
       txt += "\n";
       ant = null;
      }
     });
     if (!tem) vazias++;
     return pagina();
    });
   }
   return pagina();
  });
 }
 function lerDocx(f) {
  return Promise.all([ script(CDN.zip), f.arrayBuffer() ]).then(function(r) {
   return JSZip.loadAsync(r[1]);
  }).then(function(z) {
   var arq = z.file("word/document.xml");
   if (!arq) throw new Error("este .docx não tem o corpo do documento");
   return arq.async("string");
  }).then(function(xml) {
   var d = (new DOMParser).parseFromString(xml, "application/xml");
   var W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
   function textoP(p) {
    var s = "";
    (function anda(n) {
     for (var c = n.firstChild; c; c = c.nextSibling) {
      if (c.nodeType !== 1) continue;
      var l = c.localName;
      if (l === "t") s += c.textContent; else if (l === "tab") s += "\t"; else if (l === "br" || l === "cr") s += "\n"; else if (l === "p" && c !== p) {} else anda(c);
     }
    })(p);
    return s;
   }
   var corpo = d.getElementsByTagNameNS(W, "body")[0];
   if (!corpo) return {
    tipo: "docx",
    texto: ""
   };
   var pars = [], tabs = [];
   for (var c = corpo.firstChild; c; c = c.nextSibling) {
    if (c.nodeType !== 1) continue;
    if (c.localName === "p") {
     var t = textoP(c).trim();
     if (t) pars.push(t);
    } else if (c.localName === "tbl") tabs.push(c);
   }
   tabs.forEach(function(tb) {
    Array.prototype.forEach.call(tb.getElementsByTagNameNS(W, "tr"), function(tr) {
     var cel = [];
     Array.prototype.forEach.call(tr.childNodes, function(tc) {
      if (tc.nodeType !== 1 || tc.localName !== "tc") return;
      var ps = Array.prototype.filter.call(tc.childNodes, function(x) {
       return x.nodeType === 1 && x.localName === "p";
      }).map(textoP);
      var tx = ps.join("\n").trim();
      if (tx) cel.push(tx);
     });
     var lin = cel.join(" | ");
     if (lin) pars.push(lin);
    });
   });
   return {
    tipo: "docx",
    texto: pars.join("\n")
   };
  });
 }
 function ler(f, progresso) {
  var t = tipo(f);
  if (t === "pdf") return lerPdf(f, progresso);
  if (t === "docx") return lerDocx(f);
  if (t === "txt") return f.text().then(function(s) {
   return {
    tipo: "txt",
    texto: s
   };
  });
  return Promise.reject(new Error("formato não aceito: use PDF, Word (.docx) ou texto (.txt)"));
 }
 var trab = null, fila = {}, seq = 0;
 function trabalhador() {
  if (trab) return trab;
  var src = document.getElementById("emb-sinergia-listas").textContent + "\n;\n" + document.getElementById("emb-sinergia-motor").textContent + "\n;\n" + "onmessage=function(e){var d=e.data;try{var r=SinergiaMotor.anonimizar(d.texto,d.op);postMessage({id:d.id,ok:true,r:r});}catch(x){postMessage({id:d.id,ok:false,erro:String(x&&x.message||x)});}};";
  try {
   trab = new Worker(URL.createObjectURL(new Blob([ src ], {
    type: "text/javascript"
   })));
   trab.onmessage = function(e) {
    var f = fila[e.data.id];
    if (!f) return;
    delete fila[e.data.id];
    if (e.data.ok) f.ok(e.data.r); else f.erro(new Error(e.data.erro));
   };
   trab.onerror = function(e) {
    Object.keys(fila).forEach(function(k) {
     fila[k].erro(new Error("o motor não carregou (" + (e.message || "erro") + ")"));
     delete fila[k];
    });
    trab = null;
   };
  } catch (e) {
   trab = null;
  }
  return trab;
 }
 function motorLocal() {
  if (window.SinergiaMotor) return Promise.resolve(window.SinergiaMotor);
  return script(RAIZ + "_anonimizador/sinergia_listas.js" + V).then(function() {
   return script(RAIZ + "_anonimizador/sinergia_motor.js" + V);
  }).then(function() {
   return window.SinergiaMotor;
  });
 }
 function anonimizar(texto, op) {
  var w = trabalhador();
  if (!w) return motorLocal().then(function(M) {
   return M.anonimizar(texto, op);
  });
  return new Promise(function(ok, erro) {
   var id = ++seq;
   fila[id] = {
    ok: ok,
    erro: erro
   };
   w.postMessage({
    id: id,
    texto: texto,
    op: op || {}
   });
  }).catch(function() {
   return motorLocal().then(function(M) {
    return M.anonimizar(texto, op);
   });
  });
 }
 function nomesMeta(meta) {
  return motorLocal().then(function(M) {
   return M.nomesDosMetadados(meta);
  });
 }
 function caixasDeImagem(pg, vp, minimo) {
  return pg.getOperatorList().then(function(ol) {
   var O = pdfjsLib.OPS, U = pdfjsLib.Util, ctm = [ 1, 0, 0, 1, 0, 0 ], pilha = [], cx = [], area = vp.width * vp.height;
   for (var i = 0; i < ol.fnArray.length; i++) {
    var f = ol.fnArray[i], a = ol.argsArray[i];
    if (f === O.save) pilha.push(ctm.slice()); else if (f === O.restore) {
     if (pilha.length) ctm = pilha.pop();
    } else if (f === O.transform) ctm = U.transform(ctm, a); else if (f === O.paintFormXObjectBegin) {
     pilha.push(ctm.slice());
     if (a && a[0]) ctm = U.transform(ctm, a[0]);
    } else if (f === O.paintFormXObjectEnd) {
     if (pilha.length) ctm = pilha.pop();
    } else if (f === O.paintImageXObject || f === O.paintInlineImageXObject || f === O.paintImageMaskXObject || f === O.paintJpegXObject) {
     var m = U.transform(vp.transform, ctm), pts = [ [ 0, 0 ], [ 1, 0 ], [ 0, 1 ], [ 1, 1 ] ].map(function(p) {
      return U.applyTransform(p, m);
     });
     var xs = pts.map(function(p) {
      return p[0];
     }), ys = pts.map(function(p) {
      return p[1];
     });
     var x0 = Math.max(0, Math.min.apply(null, xs)), y0 = Math.max(0, Math.min.apply(null, ys)), x1 = Math.min(vp.width, Math.max.apply(null, xs)), y1 = Math.min(vp.height, Math.max.apply(null, ys));
     if (x1 > x0 && y1 > y0 && (x1 - x0) * (y1 - y0) >= area * minimo) cx.push([ x0, y0, x1 - x0, y1 - y0 ]);
    }
   }
   return cx;
  }).catch(function() {
   return [];
  });
 }
 function pdfTarjado(lido, trocas, progresso, op) {
  op = op || {};
  var nImg = 0, nPag = 0;
  return script(CDN.jspdf).then(function() {
   var doc = lido.doc, out = null, p = 0, A = trocas.filter(function(a) {
    return a.fim > a.ini;
   });
   function pagina() {
    p++;
    if (p > doc.numPages) {
     out.setProperties({
      title: "",
      subject: "",
      author: "",
      keywords: "",
      creator: ""
     });
     out.__imagens = nImg;
     out.__paginasCobertas = nPag;
     return out;
    }
    if (progresso) progresso("gerando o PDF tarjado, página " + p + " de " + doc.numPages);
    return doc.getPage(p).then(function(pg) {
     var v1 = pg.getViewport({
      scale: 1
     }), vp = pg.getViewport({
      scale: 2
     });
     var cv = document.createElement("canvas");
     cv.width = Math.ceil(vp.width);
     cv.height = Math.ceil(vp.height);
     var cx = cv.getContext("2d");
     cx.fillStyle = "#fff";
     cx.fillRect(0, 0, cv.width, cv.height);
     var temTexto = lido.itens.some(function(r) {
      return r.p === p && r.it.str.trim();
     });
     return pg.render({
      canvasContext: cx,
      viewport: vp
     }).promise.then(function() {
      return op.imagens === false ? [] : caixasDeImagem(pg, vp, .02);
     }).then(function(caixas) {
      var area = vp.width * vp.height, its = lido.itens.filter(function(r) {
       return r.p === p;
      }).map(function(r) {
       var t = pdfjsLib.Util.transform(vp.transform, r.it.transform);
       return {
        x: t[4],
        y: t[5],
        n: r.it.str.trim().length
       };
      });
      caixas = caixas.filter(function(b) {
       var n = 0;
       its.forEach(function(t) {
        if (t.x >= b[0] && t.x <= b[0] + b[2] && t.y >= b[1] && t.y <= b[1] + b[3]) n += t.n;
       });
       return n < Math.max(40, 400 * (b[2] * b[3]) / area);
      });
      cx.fillStyle = "#000";
      var cobreTudo = !temTexto && (caixas.length || op.imagens !== false);
      if (cobreTudo) {
       cx.fillRect(0, 0, cv.width, cv.height);
       nPag++;
       cx.fillStyle = "#fff";
       cx.font = Math.round(cv.width / 34) + "px Arial, Helvetica, sans-serif";
       cx.textAlign = "center";
       cx.fillText("página sem texto legível (imagem sem OCR): tarjada por inteiro", cv.width / 2, cv.height / 2);
       cx.textAlign = "start";
       cx.fillStyle = "#000";
      } else caixas.forEach(function(b) {
       cx.fillRect(b[0], b[1], b[2], b[3]);
       nImg++;
      });
      lido.itens.forEach(function(r) {
       if (r.p !== p) return;
       A.forEach(function(a) {
        if (a.fim <= r.ini || a.ini >= r.fim) return;
        var n = r.it.str.length, s0 = Math.max(a.ini, r.ini) - r.ini, s1 = Math.min(a.fim, r.fim) - r.ini;
        var tx = pdfjsLib.Util.transform(vp.transform, r.it.transform);
        var h = Math.hypot(tx[2], tx[3]), w = r.it.width * vp.scale;
        cx.font = Math.max(4, h) + "px Arial, Helvetica, sans-serif";
        var st = r.it.str, wT = cx.measureText(st).width || n, x = tx[4] + w * cx.measureText(st.slice(0, s0)).width / wT, bw = w * cx.measureText(st.slice(s0, s1)).width / wT, folga = h * .18;
        cx.fillRect(x - folga, tx[5] - h * 1.05, bw + 2 * folga, h * 1.35);
       });
      });
      var img = cv.toDataURL("image/jpeg", .88), or = v1.width > v1.height ? "l" : "p";
      if (!out) out = new jspdf.jsPDF({
       unit: "pt",
       format: [ v1.width, v1.height ],
       orientation: or
      }); else out.addPage([ v1.width, v1.height ], or);
      out.addImage(img, "JPEG", 0, 0, v1.width, v1.height);
      if (!cobreTudo) try {
       out.setFont("helvetica", "normal");
       var itp = lido.itens.filter(function(r) {
        return r.p === p;
       }), pI = itp.length ? itp[0].ini : 0, pF = itp.length ? itp[itp.length - 1].fim : 0;
       var Ap = A.filter(function(a) {
        return a.fim > pI && a.ini < pF;
       });
       itp.forEach(function(r) {
        if (r.p !== p || !r.it.str.trim()) return;
        var t = pdfjsLib.Util.transform(v1.transform, r.it.transform), h = Math.hypot(t[2], t[3]) || 10;
        var tv = pdfjsLib.Util.transform(vp.transform, r.it.transform);
        if (caixas.some(function(b) {
         return tv[4] >= b[0] && tv[4] <= b[0] + b[2] && tv[5] >= b[1] && tv[5] <= b[1] + b[3];
        })) return;
        var st = r.it.str, o = "";
        for (var g = r.ini; g < r.fim; g++) {
         var a = null;
         for (var q = 0; q < Ap.length; q++) if (Ap[q].ini <= g && Ap[q].fim > g) {
          a = Ap[q];
          break;
         }
         if (!a) o += st.charAt(g - r.ini); else if (g === Math.max(a.ini, r.ini)) o += a.ficou;
        }
        if (!o.trim()) return;
        out.setFontSize(h);
        var w0 = out.getTextWidth(o) || 1, esc = Math.max(10, Math.min(400, 100 * (r.it.width || w0) / w0));
        out.text(o, t[4], t[5], {
         renderingMode: "invisible",
         baseline: "alphabetic",
         horizontalScale: esc / 100
        });
       });
      } catch (e) {}
      return pagina();
     });
    });
   }
   return pagina();
  });
 }
 var CLASSES = "HABEAS CORPUS|RECURSO ORDIN[ÁA]RIO EM HABEAS CORPUS|RECURSO ESPECIAL|AGRAVO EM RECURSO ESPECIAL|AGRAVO REGIMENTAL NO|EMBARGOS DE DECLARA[ÇC][ÃA]O NO|HC|RHC|RESP|ARESP|AGRG NO|EDCL NO|RMS|MS|RCL|CC|PET|REVIS[ÃA]O CRIMINAL|RVCR|APN";
 var SIGLA = {
  "HABEAS CORPUS": "HC",
  "RECURSO ORDINARIO EM HABEAS CORPUS": "RHC",
  "RECURSO ESPECIAL": "RESP",
  "AGRAVO EM RECURSO ESPECIAL": "ARESP",
  "REVISAO CRIMINAL": "RVCR"
 };
 function processoNoTexto(t) {
  var cab = String(t || "").slice(0, 4e3);
  var rx = /\b(HABEAS CORPUS|RECURSO ORDIN[ÁA]RIO EM HABEAS CORPUS|AGRAVO EM RECURSO ESPECIAL|RECURSO ESPECIAL|REVIS[ÃA]O CRIMINAL|HC|RHC|AREsp|REsp|RMS|MS|Rcl|CC|RvCr|APn)\s*(?:N[º°o.]*\s*)?(\d{1,3}(?:\.\d{3})+|\d{4,7})\s*(?:[-\/]\s*([A-Z]{2})\b)?/i;
  var m = rx.exec(cab);
  if (!m) return "";
  var cl = m[1].toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  cl = SIGLA[cl] || cl;
  return cl + " " + m[2].replace(/\./g, "") + (m[3] ? "/" + m[3].toUpperCase() : "");
 }
 function chaveProcesso(t) {
  t = String(t || "").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\./g, "").replace(/N[º°O]\s*/g, " ").replace(/\//g, "-").replace(/\s+/g, "-").replace(/[^A-Z0-9-]/g, "").replace(/-+/g, "-");
  var m = t.match(/^([A-Z]+)-?(\d+)(?:-?([A-Z]{2}))?$/);
  return m ? m[1] + "-" + m[2].replace(/^0+(?=\d)/, "") + (m[3] ? "-" + m[3] : "") : "";
 }
 window.AnonComum = {
  ler: ler,
  tipo: tipo,
  anonimizar: anonimizar,
  nomesMeta: nomesMeta,
  pdfTarjado: pdfTarjado,
  processoNoTexto: processoNoTexto,
  chaveProcesso: chaveProcesso,
  raiz: RAIZ
 };
})();