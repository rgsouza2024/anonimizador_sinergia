(function() {
 "use strict";
 function $(i) {
  return document.getElementById(i);
 }
 function he(s) {
  return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
 }
 var LIDO = null, ULT = null, NOME_BASE = "", META = [], SEM = [], corrida = 0, timer = null;
 (function() {
  var r = document.documentElement;
  try {
   var t = localStorage.getItem("sinergia_portatil_tema");
   if (t) r.dataset.theme = t;
  } catch (e) {}
  $("tema").onclick = function() {
   var esc = r.dataset.theme === "dark";
   r.dataset.theme = esc ? "light" : "dark";
   try {
    localStorage.setItem("sinergia_portatil_tema", r.dataset.theme);
   } catch (e) {}
  };
 })();
 var CAB = null;
 function motor(estado, txt) {
  var m = $("motor");
  m.classList.toggle("vai", estado === "vai");
  $("motorTx").textContent = txt;
 }
 function conta() {
  var n = $("entrada").value.length;
  $("conta").textContent = n.toLocaleString("pt-BR") + " caractere" + (n === 1 ? "" : "s");
 }
 function nomesExtra() {
  return $("nomes").value.split(/\n/).map(function(s) {
   return s.trim();
  }).filter(Boolean);
 }
 function roda() {
  var t = $("entrada").value, id = ++corrida;
  conta();
  if (!t.trim()) {
   mostraVazio();
   return;
  }
  motor("vai", "anonimizando…");
  AnonComum.anonimizar(t, {
   ajustes: $("ajustes").checked,
   nomesMetadados: META,
   nomesManuais: nomesExtra(),
   naoTarjar: SEM
  }).then(function(r) {
   if (id !== corrida) return;
   ULT = r;
   pinta(r);
   motor("ok", "Motor Sinergia · neste computador");
  }).catch(function(e) {
   if (id !== corrida) return;
   motor("ok", "Motor Sinergia · neste computador");
   $("sit").className = "info erro";
   $("sit").textContent = "Não consegui anonimizar: " + e.message;
  });
 }
 function agenda() {
  clearTimeout(timer);
  timer = setTimeout(roda, 500);
 }
 function mostraVazio() {
  ULT = null;
  $("vazio").hidden = false;
  $("saida").hidden = true;
  $("acoes").hidden = true;
  $("cria").hidden = true;
  $("resumo").hidden = true;
  $("relBox").hidden = true;
 }
 function pinta(r) {
  $("vazio").hidden = true;
  $("saida").hidden = false;
  $("acoes").hidden = false;
  $("cria").hidden = true;
  var h = he(r.texto).replace(/&lt;(NOME_PARTE_AUTORA|NOME|NUMERO|TRECHO|EMPRESA|CNPJ|CPF\/CIN|OAB|ENDERECO|EMAIL|CEP|NUMERO RG)&gt;|\*{3,}/g, function(m) {
   return "<mark>" + m + "</mark>";
  });
  $("saida").innerHTML = h;
  var n = r.trocas.length;
  $("resumo").hidden = false;
  $("resumo").textContent = n.toLocaleString("pt-BR") + " dado" + (n === 1 ? "" : "s") + " retirado" + (n === 1 ? "" : "s") + " · " + r.segundos.toFixed(1).replace(".", ",") + " s";
  var g = {};
  r.trocas.forEach(function(x) {
   var k = x.tipo + "" + x.original + "" + x.ficou;
   g[k] = (g[k] || 0) + 1;
  });
  var linhas = Object.keys(g).map(function(k) {
   var p = k.split("");
   return {
    t: p[0],
    o: p[1],
    f: p[2],
    n: g[k]
   };
  }).sort(function(a, b) {
   return a.t.localeCompare(b.t) || b.n - a.n || a.o.localeCompare(b.o);
  });
  $("rel").innerHTML = linhas.map(function(l) {
   return "<tr><td>" + he(l.t) + "</td><td><code>" + he(l.o.replace(/\s+/g, " ")) + "</code></td><td><code>" + he(l.f) + '</code></td><td class="n">' + l.n + '</td><td><button type="button" class="destarja" data-o="' + he(l.o).replace(/"/g, "&quot;") + '" title="tira a tarja deste trecho em todo o documento">retirar tarja</button></td></tr>';
  }).join("");
  $("semBox").hidden = !SEM.length;
  $("semLista").innerHTML = SEM.map(function(o, i) {
   return '<button type="button" class="retarja" data-i="' + i + '" title="volta a tarjar"><code>' + he(o) + "</code> ×</button>";
  }).join(" ");
  $("relBox").hidden = !linhas.length;
  $("relN").textContent = linhas.length;
  $("baixarPdf").hidden = !(LIDO && LIDO.tipo === "pdf" && $("entrada").value === LIDO.texto);
  $("rotPdf").hidden = $("baixarPdf").hidden;
  $("rotImg").hidden = $("baixarPdf").hidden;
  if (!$("proc").value) {
   var p = AnonComum.processoNoTexto($("entrada").value);
   if (p) $("proc").value = p;
  }
  $("sit").textContent = "";
 }
 function carrega(f) {
  if (!f) return;
  var info = $("lido");
  info.hidden = false;
  info.className = "info";
  info.textContent = "lendo " + f.name + "…";
  NOME_BASE = String(f.name || "").replace(/\.[^.]+$/, "");
  AnonComum.ler(f, function(m) {
   info.textContent = f.name + " · " + m;
  }).then(function(l) {
   LIDO = l;
   $("entrada").value = l.texto;
   META = [];
   SEM = [];
   var d = f.name;
   if (l.tipo === "pdf") d += " · " + l.paginas + " página" + (l.paginas === 1 ? "" : "s") + (l.vazias ? " · " + l.vazias + " sem texto (imagem sem OCR: não é lida; no PDF tarjado, sai toda coberta)" : "");
   info.textContent = d;
   if (!l.texto.trim()) {
    info.className = "info erro";
    info.textContent = f.name + ": não há texto para ler (PDF de imagem, sem OCR?).";
    mostraVazio();
    return;
   }
   var p = l.meta ? AnonComum.nomesMeta(l.meta).then(function(n) {
    META = n || [];
   }) : Promise.resolve();
   p.then(function() {
    $("proc").value = "";
    roda();
   });
  }).catch(function(e) {
   info.className = "info erro";
   info.textContent = "Não consegui ler " + f.name + ": " + e.message;
  });
 }
 $("anexar").onclick = function() {
  $("arq").click();
 };
 $("arq").onchange = function() {
  if (this.files[0]) carrega(this.files[0]);
  this.value = "";
 };
 var z = $("zona");
 [ "dragenter", "dragover" ].forEach(function(ev) {
  z.addEventListener(ev, function(e) {
   e.preventDefault();
   z.classList.add("sobre");
  });
 });
 [ "dragleave", "drop" ].forEach(function(ev) {
  z.addEventListener(ev, function(e) {
   e.preventDefault();
   z.classList.remove("sobre");
  });
 });
 z.addEventListener("drop", function(e) {
  var f = e.dataTransfer.files[0];
  if (f) carrega(f);
 });
 $("entrada").addEventListener("input", function() {
  if (LIDO && $("entrada").value !== LIDO.texto) {
   LIDO = Object.assign({}, LIDO, {
    tipo: "txt"
   });
  }
  conta();
  agenda();
 });
 $("ajustes").onchange = roda;
 $("rodaNomes").onclick = function() {
  clearTimeout(timer);
  roda();
 };
 $("nomes").addEventListener("input", agenda);
 $("rel").addEventListener("click", function(e) {
  var b = e.target.closest(".destarja");
  if (!b) return;
  var o = b.getAttribute("data-o").replace(/\s+/g, " ").trim();
  if (o && SEM.indexOf(o) < 0) SEM.push(o);
  var ls = $("nomes").value.split(/\n/).filter(function(x) {
   return x.trim().toLowerCase() !== o.toLowerCase();
  });
  $("nomes").value = ls.join("\n");
  clearTimeout(timer);
  roda();
 });
 $("semLista").addEventListener("click", function(e) {
  var b = e.target.closest(".retarja");
  if (!b) return;
  SEM.splice(+b.getAttribute("data-i"), 1);
  clearTimeout(timer);
  roda();
 });
 function selecionado() {
  var e = $("entrada"), t = "";
  if (document.activeElement === e || e.selectionEnd > e.selectionStart) t = e.value.slice(e.selectionStart, e.selectionEnd);
  if (!t.trim()) {
   var s = window.getSelection();
   if (s && s.rangeCount && $("saida").contains(s.anchorNode)) t = s.toString();
  }
  return t;
 }
 $("tarjaSel").addEventListener("mousedown", function(e) {
  e.preventDefault();
 });
 $("tarjaSel").onclick = function() {
  var t = selecionado();
  if (!t.trim()) {
   sit("selecione com o mouse o trecho, no original ou no resultado, e clique de novo.", "erro");
   return;
  }
  if (/<[A-Z_\/ ]+>/.test(t)) {
   sit("o trecho selecionado já tem parte tarjada; selecione só o que ficou à mostra.", "erro");
   return;
  }
  var novas = t.split(/\n+/).map(function(x) {
   return x.replace(/\s+/g, " ").trim();
  }).filter(function(x) {
   return x.length > 1;
  });
  var ls = $("nomes").value.split(/\n/).map(function(x) {
   return x.trim();
  }).filter(Boolean);
  novas.forEach(function(x) {
   if (ls.map(function(y) {
    return y.toLowerCase();
   }).indexOf(x.toLowerCase()) < 0) ls.push(x);
   SEM = SEM.filter(function(o) {
    return o.toLowerCase() !== x.toLowerCase();
   });
  });
  $("nomes").value = ls.join("\n");
  $("nomes").closest("details").open = true;
  var e = $("entrada");
  e.selectionEnd = e.selectionStart;
  try {
   window.getSelection().removeAllRanges();
  } catch (x) {}
  clearTimeout(timer);
  roda();
  sit("tarjado em todo o documento: " + novas.join(" · "), "ok");
 };
 $("limpar").onclick = function() {
  $("entrada").value = "";
  LIDO = null;
  META = [];
  SEM = [];
  NOME_BASE = "";
  $("lido").hidden = true;
  $("proc").value = "";
  conta();
  mostraVazio();
 };
 function base() {
  var b = NOME_BASE;
  if (!b) {
   var pr = AnonComum.chaveProcesso($("proc").value);
   b = pr ? "peça " + pr.replace(/^([A-Z]+)-(\d+)-?([A-Z]{2})?$/, function(m, a, n, u) {
    return a + " " + n + (u ? " " + u : "");
   }) : "texto colado";
  }
  return b.replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 90);
 }
 function baixa(blob, nome) {
  var a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  setTimeout(function() {
   URL.revokeObjectURL(a.href);
   a.remove();
  }, 2e3);
 }
 function txtBlob() {
  return new Blob([ ULT.texto ], {
   type: "text/plain;charset=utf-8"
  });
 }
 function sit(m, cl) {
  $("sit").className = "info" + (cl ? " " + cl : "");
  $("sit").textContent = m;
 }
 $("copiar").onclick = function() {
  if (!ULT) return;
  navigator.clipboard.writeText(ULT.texto).then(function() {
   sit("copiado.", "ok");
  }, function() {
   sit("não consegui copiar; selecione o texto à mão.", "erro");
  });
 };
 $("baixar").onclick = function() {
  if (!ULT) return;
  var n = base() + " - anonimizado.txt";
  baixa(txtBlob(), n);
  sit("baixado: " + n, "ok");
 };
 var ULTPDF = null;
 function geraPdf() {
  return AnonComum.pdfTarjado(LIDO, ULT.trocas, function(m) {
   sit(m);
  }, {
   imagens: $("tarjaImg").checked
  }).then(function(o) {
   ULTPDF = o;
   return o.output("blob");
  });
 }
 $("baixarPdf").onclick = function() {
  if (!ULT || !LIDO || LIDO.tipo !== "pdf") return;
  var bt = this;
  bt.disabled = true;
  geraPdf().then(function(b) {
   var n = base() + " - anonimizado.pdf";
   baixa(b, n);
   var ex = [];
   if (ULTPDF && ULTPDF.__paginasCobertas) ex.push(ULTPDF.__paginasCobertas + " página(s) sem texto cobertas por inteiro");
   if (ULTPDF && ULTPDF.__imagens) ex.push(ULTPDF.__imagens + " imagem(ns) cobertas");
   sit("baixado: " + n + ". As páginas saem como imagem, para que nada fique escondido sob a tarja, com o texto que ficou à mostra pesquisável e copiável." + (ex.length ? " " + ex.join("; ") + "." : ""), "ok");
  }).catch(function(e) {
   sit("não consegui gerar o PDF: " + e.message, "erro");
  }).then(function() {
   bt.disabled = false;
  });
 };
 (function() {
  var FILA = [], rodando = false, parar = false;
  function qtd() {
   var n = FILA.length;
   $("loteQtd").textContent = n ? n + " arquivo" + (n === 1 ? "" : "s") + " na fila" : "nenhum arquivo na fila";
  }
  function poe(fs) {
   Array.prototype.forEach.call(fs, function(f) {
    if (AnonComum.tipo(f) && !FILA.some(function(g) {
     return g.name === f.name && g.size === f.size;
    })) FILA.push(f);
   });
   qtd();
  }
  $("loteEscolher").onclick = function() {
   $("loteArq").click();
  };
  $("loteArq").onchange = function() {
   poe(this.files);
   this.value = "";
  };
  var al = $("loteAlvo");
  [ "dragenter", "dragover" ].forEach(function(ev) {
   al.addEventListener(ev, function(e) {
    e.preventDefault();
    al.classList.add("sobre");
   });
  });
  [ "dragleave", "drop" ].forEach(function(ev) {
   al.addEventListener(ev, function(e) {
    e.preventDefault();
    al.classList.remove("sobre");
   });
  });
  al.addEventListener("drop", function(e) {
   poe(e.dataTransfer.files);
  });
  $("loteLimpar").onclick = function() {
   if (rodando) return;
   FILA = [];
   qtd();
   $("loteLog").hidden = true;
   $("loteBarra").hidden = true;
  };
  $("loteParar").onclick = function() {
   parar = true;
   this.disabled = true;
   this.textContent = "parando depois deste arquivo…";
  };
  function log(m) {
   var l = $("loteLog");
   l.hidden = false;
   l.textContent += m + "\n";
   l.scrollTop = l.scrollHeight;
  }
  function limpaNome(n) {
   return String(n).replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || "documento";
  }
  function csv(v) {
   v = String(v == null ? "" : v);
   return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function roda(gravar, fim) {
   if (rodando) return;
   if (!FILA.length) {
    log("Coloque arquivos na fila.");
    return;
   }
   var querTxt = $("loteTxt").checked, querPdf = $("lotePdf").checked;
   if (!querTxt && !querPdf) {
    log("Marque o que salvar: texto, PDF tarjado ou os dois.");
    return;
   }
   rodando = true;
   parar = false;
   var lista = FILA.slice(), usados = {}, linhas = [ [ "arquivo", "páginas", "páginas sem texto", "dados retirados", "resultado", "o que foi tarjado" ] ], ok = 0, falhou = 0, t0 = Date.now();
   $("loteParar").hidden = false;
   $("loteParar").disabled = false;
   $("loteParar").textContent = "Parar";
   [ "lotePasta", "loteZip", "loteLimpar" ].forEach(function(i) {
    $(i).disabled = true;
   });
   var bar = $("loteBarra");
   bar.hidden = false;
   bar.max = lista.length;
   bar.value = 0;
   $("loteLog").textContent = "";
   log("Começando: " + lista.length + " arquivo(s).");
   var d = new Date, dd = function(n) {
    return (n < 10 ? "0" : "") + n;
   }, RAIZ_L = "Anonimizados " + d.getFullYear() + "-" + dd(d.getMonth() + 1) + "-" + dd(d.getDate()) + " " + dd(d.getHours()) + "h" + dd(d.getMinutes()) + "/";
   function nomeLivre(b, ext) {
    var sub = ext === ".pdf" ? "PDF tarjado/" : "Texto/", n = b + " - anonimizado" + ext, k = 2;
    while (usados[(sub + n).toLowerCase()]) n = b + " (" + k++ + ") - anonimizado" + ext;
    usados[(sub + n).toLowerCase()] = 1;
    return RAIZ_L + sub + n;
   }
   var i = 0;
   function proximo() {
    if (parar || i >= lista.length) return terminar();
    var f = lista[i++], b = limpaNome(f.name), l = null, res = null, info = {
     p: "",
     v: ""
    };
    log("[" + i + "/" + lista.length + "] " + f.name);
    return AnonComum.ler(f).then(function(x) {
     l = x;
     if (l.tipo === "pdf") {
      info.p = l.paginas;
      info.v = l.vazias || 0;
     }
     if (!l.texto.trim() && !(l.tipo === "pdf" && querPdf)) throw new Error("sem texto para ler (imagem sem OCR?)");
     return l.meta ? AnonComum.nomesMeta(l.meta) : [];
    }).then(function(meta) {
     return AnonComum.anonimizar(l.texto, {
      ajustes: $("ajustes").checked,
      nomesMetadados: meta || [],
      nomesManuais: nomesExtra(),
      naoTarjar: SEM
     });
    }).then(function(r) {
     res = r;
     var p = Promise.resolve();
     if (querTxt && l.texto.trim()) p = p.then(function() {
      return gravar(nomeLivre(b, ".txt"), new Blob([ r.texto ], {
       type: "text/plain;charset=utf-8"
      }));
     });
     if (querPdf && l.tipo === "pdf") p = p.then(function() {
      return AnonComum.pdfTarjado(l, r.trocas, null, {
       imagens: $("loteImg").checked
      });
     }).then(function(o) {
      return gravar(nomeLivre(b, ".pdf"), o.output("blob"));
     });
     return p;
    }).then(function() {
     ok++;
     var g = {};
     res.trocas.forEach(function(x) {
      var k = x.original.replace(/\s+/g, " ").trim();
      g[k] = (g[k] || 0) + 1;
     });
     linhas.push([ f.name, info.p, info.v, res.trocas.length, "ok", Object.keys(g).map(function(k) {
      return k + (g[k] > 1 ? " (" + g[k] + ")" : "");
     }).join(" | ") ]);
     log("   ok: " + res.trocas.length + " dado(s) retirado(s)" + (info.v ? "; " + info.v + " página(s) sem texto" : ""));
    }).catch(function(e) {
     falhou++;
     linhas.push([ f.name, info.p, info.v, "", "falhou: " + (e && e.message || e), "" ]);
     log("   FALHOU: " + (e && e.message || e));
    }).then(function() {
     try {
      if (l && l.doc) l.doc.destroy();
     } catch (e) {}
     bar.value = i;
     return proximo();
    });
   }
   function terminar() {
    var txt = "\ufeff" + linhas.map(function(r) {
     return r.map(csv).join(";");
    }).join("\r\n");
    return gravar(RAIZ_L + "_relatorio do lote - o que foi tarjado.csv", new Blob([ txt ], {
     type: "text/csv;charset=utf-8"
    })).then(function() {
     return fim && fim();
    }).then(function() {
     log((parar ? "Parado pelo usuário. " : "Concluído. ") + ok + " anonimizado(s), " + falhou + " com falha, em " + Math.round((Date.now() - t0) / 1e3) + ' s. Os resultados estão na pasta "' + RAIZ_L.slice(0, -1) + '", separados em Texto e PDF tarjado; a planilha _relatorio do lote mostra o que foi tarjado em cada arquivo. Os originais não foram alterados nem copiados.');
    }).catch(function(e) {
     log("Erro ao gravar: " + (e && e.message || e));
    }).then(function() {
     rodando = false;
     $("loteParar").hidden = true;
     [ "lotePasta", "loteZip", "loteLimpar" ].forEach(function(i) {
      $(i).disabled = false;
     });
    });
   }
   proximo();
  }
  $("lotePasta").onclick = function() {
   if (!window.showDirectoryPicker) {
    log("Este navegador não deixa escolher a pasta. Use o Chrome ou o Edge, ou baixe tudo num .zip.");
    return;
   }
   if (!FILA.length) {
    log("Coloque arquivos na fila.");
    return;
   }
   window.showDirectoryPicker({
    mode: "readwrite"
   }).then(function(dir) {
    log("Pasta escolhida: " + dir.name);
    var pastas = {};
    function pasta(cam) {
     var ps = cam.split("/"), p = Promise.resolve(dir), ac = "";
     ps.forEach(function(x) {
      ac += x + "/";
      var k = ac;
      p = p.then(function(h) {
       return pastas[k] || (pastas[k] = h.getDirectoryHandle(x, {
        create: true
       }));
      });
     });
     return p;
    }
    roda(function(nome, blob) {
     var i = nome.lastIndexOf("/");
     return pasta(nome.slice(0, i)).then(function(h) {
      return h.getFileHandle(nome.slice(i + 1), {
       create: true
      });
     }).then(function(h) {
      return h.createWritable();
     }).then(function(w) {
      return w.write(blob).then(function() {
       return w.close();
      });
     });
    });
   }).catch(function(e) {
    if (e && e.name === "AbortError") return;
    log("Não consegui abrir a pasta: " + (e && e.message || e) + ". Baixe tudo num .zip.");
   });
  };
  $("loteZip").onclick = function() {
   if (!FILA.length) {
    log("Coloque arquivos na fila.");
    return;
   }
   var z = new JSZip;
   roda(function(nome, blob) {
    z.file(nome, blob);
    return Promise.resolve();
   }, function() {
    log("Montando o .zip…");
    return z.generateAsync({
     type: "blob"
    }).then(function(b) {
     baixa(b, "anonimizados em lote.zip");
    });
   });
  };
 })();
 window.__anonCarregar = function(f) {
  carrega(f);
 };
 conta();
})();