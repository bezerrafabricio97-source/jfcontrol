// T11 SPORTS v6 — Layout completo, sem bug de tela branca, fullscreen
import { useState, useEffect, useMemo } from "react";
import { hoje, isoLocal, mesAtual, mesPrev, semIni, diasDesde } from "./lib/datas";
import { r, isEstoque, lucroPedido, aReceber, totaisDoMes, estoque, ajustarEstoque, metaPedidos } from "./lib/calculos";
import { DB_KEY, carregar, salvar } from "./lib/armazenamento";
import logoT11 from "./assets/logo-t11.png";
import { migrar, aoSalvar } from "./lib/modelo";
import { PageHoje, PageCaptacao, CartaoLote, CartaoCaixaReal, CartaoRegras } from "./Novo";
import { PaginaBackup, TelaErroDados, TelaAcesso, temSenha, ultimoBackup } from "./Protecao";

const TAMANHOS = ["P","M","G","GG","XGG"];
const TIMES = ["Bahia","Vitória","Flamengo","Corinthians","São Paulo","Palmeiras","Vasco","Outro"];
const UNIFORMES = ["Uniforme 1","Uniforme 2","Goleiro","Treino"];
const ST_PEDIDO = ["Reservado","Confirmado","Comprado","Em transporte","Chegou","Entregue","Cancelado"];
const ST_PEDIDO_FORM = ST_PEDIDO;
const ST_FORN = ["Lista de Espera","Pedido Feito","Chegou - Estoque","Chegou - Vendido"];
const CATS_DESP = ["Produto / Estoque","Taxa / Importação","Ferramenta / Software","Frete","Outros"];
const CATS_REC = ["Venda","Aporte de Sócio","Outros"];
const CATS_TAR = ["Pedido","Estoque","Financeiro","Cliente","Outro"];
// ── WORK — Centro Operacional: áreas fixas, urgência, status e recorrência ──
const CATEGORIAS_WORK = ["Marketing","Comercial","CRM","Operacional","Financeiro","Sistema","Estratégia"];
const ICONE_AREA_WORK = {Marketing:"📣",Comercial:"🛒",CRM:"👥",Operacional:"⚙️",
  Financeiro:"💰",Sistema:"💻","Estratégia":"🎯"};
const URGENCIAS_WORK = ["Crítica","Alta","Média","Baixa"];
const STATUS_WORK = ["Pendente","Em Andamento","Concluído","Cancelado"];
const RECORRENCIAS_WORK = ["Nenhuma","Diária","Semanal","Mensal","Personalizada"];
const ORDEM_URGENCIA_WORK = {"Crítica":0,"Alta":1,"Média":2,"Baixa":3};
const COR_URGENCIA_WORK = {"Crítica":"#dc2626","Alta":"#ea580c","Média":"#ca8a04","Baixa":"#9ca3af"};
const COR_STATUS_WORK = {"Pendente":"#9ca3af","Em Andamento":"#2563eb","Concluído":"#16a34a","Cancelado":"#d1d5db"};
// Compat: categorias da antiga tela "Tarefas" (Pedido/Estoque/Financeiro/Cliente/Outro)
// migram pro novo conjunto de categorias do Work.
const MAP_CATEGORIA_TAREFA_ANTIGA={Pedido:"Operacional",Estoque:"Operacional",Financeiro:"Financeiro",
  Cliente:"Comercial",Outro:"Operacional"};
// Compat: primeira versão das áreas do Work (Marketing/Operacional/Financeiro/
// Estoque/Aplicativo/Conteúdo/Compras) migra pro novo conjunto de 7 áreas fixas.
const MAP_AREA_WORK_V1_V2={Marketing:"Marketing",Operacional:"Operacional",Financeiro:"Financeiro",
  Estoque:"Operacional",Aplicativo:"Sistema","Conteúdo":"Marketing",Compras:"Operacional"};
// Uma tarefa "merece atenção" na Central quando é urgente (Alta/Crítica) e ainda
// está pendente. Concluída ou de baixa urgência não aparece lá — ela só aparece no Work.
// Regra de visibilidade na Central (não é mais só "Alta/Crítica + Pendente"):
// - Crítica: aparece sempre, seja qual for o status em aberto.
// - Alta: aparece quando está atrasada OU vencendo em até 2 dias.
// - Mostrar na Central = Sim (flag manual): aparece independente de tudo.
// - Média/Baixa: nunca aparecem sozinhas — só se marcadas manualmente.
function tarefaMereceAtencao(t){
  if(t.status==="Concluído"||t.status==="Cancelado")return false;
  if(t.mostrarNaCentral)return true;
  if(t.urgencia==="Crítica")return true;
  if(t.urgencia==="Alta"){
    if(!t.prazo)return false;
    const atrasada=t.prazo<hoje();
    const diasAte=-diasDesde(t.prazo);
    return atrasada||(diasAte>=0&&diasAte<=2);
  }
  return false;
}
function ordenarTarefasPorPrioridade(lista){
  return[...lista].sort((a,b)=>{
    const u=(ORDEM_URGENCIA_WORK[a.urgencia]??2)-(ORDEM_URGENCIA_WORK[b.urgencia]??2);
    if(u!==0)return u;
    return(a.prazo||"9999-99-99").localeCompare(b.prazo||"9999-99-99");
  });
}
// ── OBJETIVOS — tarefa especial com etapas em sequência (o "mapa" do usuário) ──
// Só uma etapa "existe" por vez: a primeira ainda não concluída. As de trás
// ficam como histórico, as de frente ficam bloqueadas até chegar a vez delas.
function proximaEtapaPendente(etapas){
  return(etapas||[]).find(e=>!e.concluida)||null;
}
function progressoEtapas(etapas){
  const total=(etapas||[]).length;
  const feitas=(etapas||[]).filter(e=>e.concluida).length;
  return{feitas,total};
}
// Acrescenta um evento ao histórico da tarefa (nunca apaga o que já tinha).
function registrarHistorico(tarefa,texto){
  return[...(tarefa.historico||[]),{data:hoje(),texto}];
}
// Segunda a domingo da semana atual, no formato usado pela faixa "Semana" do Work.
function diasDaSemanaAtual(){
  const labels=["SEG","TER","QUA","QUI","SEX","SÁB","DOM"];
  const hoje_d=new Date();
  const diaSemana=hoje_d.getDay(); // 0=Dom..6=Sáb
  const diffSeg=diaSemana===0?-6:1-diaSemana;
  const seg=new Date(hoje_d);seg.setDate(hoje_d.getDate()+diffSeg);
  return labels.map((label,i)=>{
    const d=new Date(seg);d.setDate(seg.getDate()+i);
    return{label,data:isoLocal(d)};
  });
}
// "Hoje" / "Amanhã" / dia da semana por extenso — usado nas Próximas Ações.
function rotuloDia(dataStr){
  const hj=hoje();
  if(dataStr===hj)return"Hoje";
  const d=new Date(dataStr+"T00:00:00");
  const amanha=new Date();amanha.setDate(amanha.getDate()+1);
  if(dataStr===isoLocal(amanha))return"Amanhã";
  const nome=d.toLocaleDateString("pt-BR",{weekday:"long"});
  return nome.charAt(0).toUpperCase()+nome.slice(1);
}
// Calcula a próxima data de uma tarefa recorrente a partir da data-base.
function proximaOcorrencia(dataBase,recorrencia,recorrenciaDias){
  const d=new Date(`${dataBase||hoje()}T00:00:00`);
  if(recorrencia==="Diária")d.setDate(d.getDate()+1);
  else if(recorrencia==="Semanal")d.setDate(d.getDate()+7);
  else if(recorrencia==="Mensal")d.setMonth(d.getMonth()+1);
  else if(recorrencia==="Personalizada")d.setDate(d.getDate()+(Number(recorrenciaDias)||1));
  else return null;
  return isoLocal(d);
}
// ── Missões automáticas geradas por outros módulos ──────────────
// Cada regra só gera UMA vez por evento (marca com origemKey e confere se já
// existe antes de criar de novo — nunca duplica o mesmo aviso).
function gerarMissoesAutomaticas(db){
  const propostas=[];
  const existeQualquer=key=>db.tarefas.some(t=>t.origemKey===key);
  const existeAberta=key=>db.tarefas.some(t=>t.origemKey===key&&(t.status==="Pendente"||t.status==="Em Andamento"));

  // Pedido entregue → pós-venda alguns dias depois
  db.pedidos.filter(p=>!isEstoque(p)&&p.status==="Entregue"&&p.data).forEach(p=>{
    const dias=diasDesde(p.data);
    const key=`posvenda-${p.id}`;
    if(dias!==null&&dias>=3&&!existeQualquer(key)){
      const cli=db.clientes.find(c=>clienteCorrespondePedido(c,p));
      propostas.push({titulo:`Pós-venda: ${p.cliente||"cliente"}`,
        descricao:"Perguntar se chegou tudo bem e se o cliente gostou.",
        categoria:"CRM",urgencia:"Média",prazo:hoje(),status:"Pendente",responsavel:"",
        recorrencia:"Nenhuma",clienteId:cli?.id,clienteNome:cli?.nome||p.cliente,
        origemKey:key,origemAuto:true});
    }
  });

  // Estoque crítico → gerar compra (só enquanto não houver uma tarefa em aberto pra esse produto)
  db.produtos.filter(p=>(p.qtd||0)<=1).forEach(p=>{
    const key=`compra-estoque-${p.id}`;
    if(!existeAberta(key)){
      const nome=`${p.time||""} ${p.uniforme||""} ${p.tamanho||""}`.replace(/\s+/g," ").trim();
      propostas.push({titulo:`Comprar mais: ${nome||"produto"}`,
        descricao:"Estoque crítico (1 unidade ou menos).",
        categoria:"Operacional",urgencia:"Alta",prazo:hoje(),status:"Pendente",responsavel:"",
        recorrencia:"Nenhuma",origemKey:key,origemAuto:true});
    }
  });

  // Cliente recorrente (3+ compras) → oferecer novidade — dispara uma vez por cliente
  db.clientes.forEach(c=>{
    const key=`oferta-${c.id}`;
    if(pedidosDoCliente(c,db.pedidos).length>=3&&!existeQualquer(key)){
      propostas.push({titulo:`Oferecer novidade para ${c.nome}`,
        descricao:"Cliente recorrente — bom momento pra avisar de um lançamento novo.",
        categoria:"Comercial",urgencia:"Média",prazo:hoje(),status:"Pendente",responsavel:"",
        recorrencia:"Nenhuma",clienteId:c.id,clienteNome:c.nome,origemKey:key,origemAuto:true});
    }
  });

  return propostas;
}
const KANBAN = [
  {key:"A Fazer",label:"PRODUZIR",icon:"📦",color:"#f97316"},
  {key:"Pedido Feito",label:"ENTREGAR",icon:"✈️",color:"#2563eb"},
  {key:"Entregue",label:"ENVIADO",icon:"✅",color:"#16a34a"},
];
const ST_STYLE = {
  "Reservado":       {bg:"#fff7ed",fg:"#c2410c",bd:"#fed7aa"},
  "Confirmado":      {bg:"#f6eef0",fg:"#5c1c2d",bd:"#e3c9d0"},
  "Comprado":        {bg:"#eff6ff",fg:"#2563eb",bd:"#bfdbfe"},
  "Em transporte":   {bg:"#faf5ff",fg:"#7c3aed",bd:"#e9d5ff"},
  "Chegou":          {bg:"#ecfdf5",fg:"#065f46",bd:"#6ee7b7"},
  "A Fazer":         {bg:"#fff7ed",fg:"#ea580c",bd:"#fed7aa"},
  "Pedido Feito":    {bg:"#eff6ff",fg:"#2563eb",bd:"#bfdbfe"},
  "Em transporte":   {bg:"#faf5ff",fg:"#7c3aed",bd:"#e9d5ff"},
  "Entregue":        {bg:"#f0fdf4",fg:"#16a34a",bd:"#bbf7d0"},
  "Cancelado":       {bg:"#fef2f2",fg:"#dc2626",bd:"#fecaca"},
  "Estoque":         {bg:"#ecfdf5",fg:"#065f46",bd:"#6ee7b7"},
  "Atrasado":        {bg:"#fef2f2",fg:"#7f1d1d",bd:"#dc2626"},
  "Lista de Espera": {bg:"#f9fafb",fg:"#6b7280",bd:"#e5e7eb"},
  "Chegou - Estoque":{bg:"#f0fdf4",fg:"#16a34a",bd:"#bbf7d0"},
  "Chegou - Vendido":{bg:"#eff6ff",fg:"#2563eb",bd:"#bfdbfe"},
};

const brl=(n)=>(n||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
// Verifica se pedido é para estoque (não conta nas métricas de vendas)
function isAtrasado(p){
  if(isEstoque(p))return false;
  if(!["Reservado","Confirmado"].includes(p.status))return false;
  if(!p.data)return false;
  return diasDesde(p.data)>7;
}
// Indicadores operacionais usados tanto no Dashboard quanto no Central Work —
// centralizados aqui pra não correr o risco dos dois lugares divergirem.
function calcularIndicadoresOperacionais(db){
  const emTransp=db.pedidos.filter(p=>p.status==="Em transporte").length;
  const atrasados=db.pedidos.filter(isAtrasado).length;
  const estoqueCritico=db.produtos.filter(p=>(p.qtd||0)<=1).length;
  const inicioSemana=(()=>{const d=new Date();const dia=d.getDay();const diff=(dia===0?6:dia-1);d.setDate(d.getDate()-diff);return isoLocal(d);})();
  const vendasSemana=db.pedidos.filter(p=>!isEstoque(p)&&p.data>=inicioSemana).length;
  const metaSemana=db.meta.pedidos>0?Math.max(1,Math.round(db.meta.pedidos/4)):7;
  return{emTransp,atrasados,estoqueCritico,vendasSemana,metaSemana};
}
// Indicadores comerciais pro Radar Comercial da Central. Usa a mesma fórmula de
// lucro já validada no Custo/Lucro (recebido - custo total, nunca faturamento
// projetado) — não recria a regra financeira, só reaplica no mês atual.
function calcularIndicadoresComerciais(db){
  const m=mesAtual();
  const pedidosMes=db.pedidos.filter(p=>!isEstoque(p)&&p.data?.startsWith(m));
  const vendasMes=pedidosMes.length;
  const doMes=totaisDoMes(db,m);
  const recebidoMes=doMes.recebido;
  const lucroMes=doMes.lucroRecebido;
  const aguardandoPagamento=db.pedidos.filter(p=>!isEstoque(p)&&
    aReceber(p)>0).length;
  const interessados=db.clientes.filter(c=>c.estagioComercial==="Interessado"||c.estagioComercial==="Lead").length;
  const followUpsPendentes=db.tarefas.filter(t=>t.categoria==="CRM"&&t.status!=="Concluído"&&t.status!=="Cancelado").length;
  const recompras=db.clientes.filter(c=>pedidosDoCliente(c,db.pedidos).length>0&&situacaoRecenciaCliente(c,db.pedidos)==="Inativo").length;
  return{vendasMes,recebidoMes,lucroMes,aguardandoPagamento,interessados,followUpsPendentes,recompras};
}
// Camada de recomendação inteligente — SEM IA, só regras sobre dados reais.
// Preparado pra uso futuro (ex: um painel de "insights"); não é renderizado em
// lugar nenhum ainda, propositalmente, pra não empilhar mais uma seção na Central agora.
function gerarRecomendacoes(db,comercial){
  const rec=[];
  const ultimaVenda=db.pedidos.filter(p=>!isEstoque(p)&&p.data).reduce((max,p)=>p.data>max?p.data:max,"");
  const diasSemVenda=ultimaVenda?diasDesde(ultimaVenda):null;
  if(diasSemVenda!==null&&diasSemVenda>=3)rec.push(`Você está há ${diasSemVenda} dias sem registrar venda.`);
  if(comercial.followUpsPendentes>0)rec.push(`Existem ${comercial.followUpsPendentes} follow-ups pendentes no Work.`);
  const estoqueCriticoQtd=db.produtos.filter(p=>(p.qtd||0)<=1).length;
  if(estoqueCriticoQtd>0)rec.push(`Existem ${estoqueCriticoQtd} produtos com estoque crítico.`);
  const metaLucro=db.meta.lucro||0;
  if(metaLucro>0&&comercial.lucroMes<metaLucro*0.5)rec.push("Seu objetivo mensal de lucro ainda está distante.");
  if(comercial.recompras>0)rec.push(`Você possui ${comercial.recompras} clientes sem comprar há mais de 90 dias.`);
  return rec;
}
// ── CRM — helpers de negócio ────────────────────────────────────
const ORIGENS_CLIENTE=["Futebol","Grupo WhatsApp","Indicação","Instagram","Facebook","TikTok","Cliente antigo","Outro"];
// Estágio comercial: onde a pessoa está no caminho até virar cliente (e recliente).
const ESTAGIOS_COMERCIAIS=["Lead","Interessado","Cliente"];
const COR_ESTAGIO_COMERCIAL={Lead:"#9ca3af",Interessado:"#ca8a04",Cliente:"#16a34a"};
const STATUS_CLIENTE=["Ativo","Inativo","Bloqueado"];
const SITUACAO_PAGAMENTO=["Bom Pagador","Neutro","Atenção"];
const COR_SITUACAO_PAGAMENTO={"Bom Pagador":"#16a34a",Neutro:"#9ca3af","Atenção":"#dc2626"};
// Um pedido "pertence" a um cliente se o telefone bater (só dígitos) ou, na
// falta disso, se o nome bater (sem diferenciar maiúsculas/espaços nas pontas).
function clienteCorrespondePedido(c,p){
  const telC=(c.telefone||"").replace(/\D/g,"");
  const telP=(p.telefone||"").replace(/\D/g,"");
  if(telC&&telP&&telC===telP)return true;
  return !!((c.nome||"").trim().toLowerCase()&&(c.nome||"").trim().toLowerCase()===(p.cliente||"").trim().toLowerCase());
}
function pedidosDoCliente(c,pedidos){
  return pedidos.filter(p=>!isEstoque(p)&&clienteCorrespondePedido(c,p));
}
function ultimaCompraCliente(c,pedidos){
  const ps=pedidosDoCliente(c,pedidos).filter(p=>p.data);
  if(ps.length===0)return null;
  return ps.reduce((max,p)=>p.data>max?p.data:max,ps[0].data);
}
const deveCliente=(c,pedidos)=>r(pedidosDoCliente(c,pedidos).reduce((a,p)=>a+aReceber(p),0));
function situacaoRecenciaCliente(c,pedidos){
  const dias=diasDesde(ultimaCompraCliente(c,pedidos));
  return(dias!==null&&dias<=90)?"Ativo":"Inativo";
}
// Linha do tempo: eventos de compra/pagamento/entrega são sempre calculados a
// partir dos Pedidos (nunca duplicados aqui). Só o que não existe em outro
// lugar (cadastro, notas manuais) fica de fato guardado em cliente.timeline.
function timelineCliente(c,pedidos){
  const eventos=[];
  if(c.criadoEm)eventos.push({data:c.criadoEm,texto:"Cliente cadastrado"});
  pedidosDoCliente(c,pedidos).forEach(p=>{
    const desc=`${p.time||p.camisa||""}${p.uniforme?` (${p.uniforme})`:""}${p.tamanho?` · ${p.tamanho}`:""}`.trim();
    if(p.data)eventos.push({data:p.data,texto:`Comprou ${desc||"uma camisa"}`});
    if((p.valorRecebido||0)>0)eventos.push({data:p.data,texto:"Pagamento recebido"});
    if(p.status==="Entregue")eventos.push({data:p.data,texto:"Pedido entregue"});
  });
  (c.timeline||[]).forEach(e=>eventos.push({data:e.data,texto:e.texto}));
  return eventos.filter(e=>e.data).sort((a,b)=>a.data.localeCompare(b.data));
}
const fmtData=(d)=>{
  if(!d)return"—";
  const [ano,mes,dia]=d.split("-");
  if(!ano||!mes||!dia)return d;
  return `${dia}/${mes}/${ano}`;
};
const pct=(n)=>`${(n||0).toFixed(1)}%`;

let _academiaIdSeq=1;
function criarAula(titulo,tempoEstimadoMin=15,xp=50){
  return{id:_academiaIdSeq++,titulo,resumo:"",concluida:false,checklist:[],observacoes:"",
    links:[],tempoEstimadoMin,xp};
}
function criarFerramenta(dados){
  return{id:_academiaIdSeq++,nome:"",custo:"Gratuito",funcao:"",quandoUsar:"",pontosFortes:"",
    limitacoes:"",comoAjudaT11:"",casosReais:"",nivel:"Fácil",...dados};
}
function criarModuloAcademia(nome,aulas=[],ferramentas=[],aplicacoes=[]){
  return{id:_academiaIdSeq++,nome,aulas,ferramentas,
    aplicacoes:aplicacoes.map(texto=>({id:_academiaIdSeq++,texto,data:hoje(),enviadaParaWork:false})),
    biblioteca:[]};
}
const TRILHA_ACADEMIA_BASE=[
  criarModuloAcademia("Mentalidade Empresarial",[criarAula("Introdução à Mentalidade Empresarial")]),
  criarModuloAcademia("Organização",[criarAula("Introdução à Organização")],
    [criarFerramenta({nome:"NotebookLM",custo:"Gratuito",funcao:"Organização de conhecimento com IA",
      quandoUsar:"Organizar conhecimento, criar biblioteca, consultar documentos",
      pontosFortes:"Organiza documentos e gera resumos automaticamente",
      limitacoes:"Precisa fazer upload dos documentos manualmente",
      comoAjudaT11:"Virar a central de conhecimento da empresa",
      casosReais:"Organizar contratos e fichas técnicas dos fornecedores",nivel:"Fácil"})]),
  criarModuloAcademia("Marketing",["O que é Marketing","Os 4 Ps","Oferta","Posicionamento","Público",
    "Jornada do Cliente","Valor Percebido","Funil","Branding Básico"].map(t=>criarAula(t))),
  criarModuloAcademia("Copywriting",[criarAula("Introdução ao Copywriting")],
    [criarFerramenta({nome:"ChatGPT",custo:"Gratuito",funcao:"Assistente de IA generalista para texto",
      quandoUsar:"Brainstorm, copy, CTA, estratégia",
      pontosFortes:"Versátil e rápido pra gerar variações de texto",
      limitacoes:"Pode soar genérico se o prompt for vago",
      comoAjudaT11:"Escrever posts e mensagens de venda mais rápido",
      casosReais:"Escrever legendas de post do Instagram da T11",nivel:"Fácil"}),
     criarFerramenta({nome:"Claude",custo:"Gratuito",funcao:"Assistente de IA para textos e documentos longos",
      quandoUsar:"Documentação, organização, textos longos",
      pontosFortes:"Ótimo em manter contexto em textos grandes",
      limitacoes:"Pode ser mais cauteloso em respostas criativas",
      comoAjudaT11:"Documentar processos internos da loja",
      casosReais:"Escrever o roteiro completo de uma campanha",nivel:"Fácil"}),
     criarFerramenta({nome:"Google AI Studio (Gemini)",custo:"Gratuito",funcao:"IA do Google com grande janela de contexto",
      quandoUsar:"Grandes contextos, brainstorm, análise de documentos",
      pontosFortes:"Consegue processar muito texto de uma vez",
      limitacoes:"Respostas às vezes mais genéricas",
      comoAjudaT11:"Analisar relatórios de vendas extensos",
      casosReais:"Resumir uma planilha inteira de pedidos do mês",nivel:"Fácil"})]),
  criarModuloAcademia("Branding",[criarAula("Introdução ao Branding")],
    [criarFerramenta({nome:"ChatGPT",custo:"Gratuito",funcao:"Apoio estratégico de marca",
      quandoUsar:"Estratégia, posicionamento, arquétipo de marca",
      pontosFortes:"Ajuda a estruturar o raciocínio de marca",
      limitacoes:"Não substitui pesquisa real com clientes",
      comoAjudaT11:"Definir o posicionamento da T11 Sports",
      casosReais:"Estruturar o arquétipo de marca da T11",nivel:"Fácil"}),
     criarFerramenta({nome:"Canva AI",custo:"Gratuito",funcao:"Design gráfico com IA",
      quandoUsar:"Posts, paletas de cores, mockups",
      pontosFortes:"Templates prontos e fácil de usar",
      limitacoes:"Menos flexível que um editor profissional",
      comoAjudaT11:"Criar posts e stories no padrão visual da marca",
      casosReais:"Posts diários do Instagram da T11",nivel:"Fácil"}),
     criarFerramenta({nome:"Midjourney",custo:"Premium",funcao:"Geração de imagens artísticas",
      quandoUsar:"Conceitos visuais, moodboards",
      pontosFortes:"Qualidade visual muito alta",
      limitacoes:"Pago e sem controle fino sobre texto/detalhes",
      comoAjudaT11:"Criar conceitos visuais pra linha casual",
      casosReais:"Moodboard de uma nova coleção",nivel:"Médio"})]),
  criarModuloAcademia("Design",[criarAula("Introdução ao Design")],
    [criarFerramenta({nome:"CapCut AI",custo:"Gratuito",funcao:"Edição de vídeo com IA",
      quandoUsar:"Legendas, Reels, TikTok, Shorts",
      pontosFortes:"Fácil de usar, legenda automática",
      limitacoes:"Recursos avançados de edição são limitados",
      comoAjudaT11:"Editar vídeos de vendas rapidamente",
      casosReais:"Reels de lançamento de camisa nova",nivel:"Fácil"}),
     criarFerramenta({nome:"ElevenLabs",custo:"Baixo custo",funcao:"Narração e clonagem de voz",
      quandoUsar:"Áudios, locução, vídeos",
      pontosFortes:"Voz sintética muito natural",
      limitacoes:"Plano gratuito tem limite de caracteres",
      comoAjudaT11:"Narrar vídeos promocionais sem gravar a própria voz",
      casosReais:"Narração de um Reel de lançamento",nivel:"Fácil"})]),
  criarModuloAcademia("CRM",[criarAula("Introdução a CRM")],[],["Cadastrar clientes antigos"]),
  criarModuloAcademia("Funil de Vendas",[criarAula("Introdução a Funil de Vendas")]),
  criarModuloAcademia("WhatsApp Business",[criarAula("Introdução a WhatsApp Business")]),
  criarModuloAcademia("Inteligência Artificial",
    ["O que é IA","Como usar IA corretamente","Engenharia de Prompt","Automação","Agentes","Fluxos",
     "IA para Marketing","IA para Design","IA para Atendimento","IA para Programação","IA para Pesquisa",
     "IA para Gestão","IA para Negócios"].map(t=>criarAula(t)),
    [criarFerramenta({nome:"ChatGPT",custo:"Gratuito",funcao:"Assistente de IA generalista",
      quandoUsar:"Estratégia, planejamento, marketing, estudos, gestão",
      pontosFortes:"Versátil, rápido, bom em brainstorm e redação",
      limitacoes:"Pode errar fatos e não tem acesso a dados internos da T11",
      comoAjudaT11:"Planejar campanhas, escrever copy, organizar processos",
      casosReais:"Criar posts para redes sociais e planejar promoções",nivel:"Fácil"}),
     criarFerramenta({nome:"Claude",custo:"Gratuito",funcao:"IA para desenvolvimento e documentos longos",
      quandoUsar:"Programação, organização, grandes documentos",
      pontosFortes:"Ótimo em código e em manter contexto de textos longos",
      limitacoes:"Pode ser mais lento em tarefas simples do dia a dia",
      comoAjudaT11:"Desenvolver e manter o próprio sistema (JFControl)",
      casosReais:"Construção deste aplicativo, módulo por módulo",nivel:"Médio"}),
     criarFerramenta({nome:"Gemini (Google AI Studio)",custo:"Gratuito",funcao:"IA com grande janela de contexto",
      quandoUsar:"Pesquisa, análise de documentos grandes",
      pontosFortes:"Contexto enorme, integra com produtos Google",
      limitacoes:"Respostas às vezes mais genéricas",
      comoAjudaT11:"Analisar relatórios extensos de vendas",
      casosReais:"Analisar uma planilha inteira de pedidos do mês",nivel:"Fácil"}),
     criarFerramenta({nome:"Perplexity",custo:"Gratuito",funcao:"Motor de busca com IA",
      quandoUsar:"Pesquisa de mercado, concorrentes, tendências, atualizações",
      pontosFortes:"Cita fontes e traz informação atual",
      limitacoes:"Menos criativo que outras IAs pra gerar conteúdo",
      comoAjudaT11:"Pesquisar concorrentes e tendências de moda esportiva",
      casosReais:"Pesquisar preço de fornecedores novos",nivel:"Fácil"}),
     criarFerramenta({nome:"NotebookLM",custo:"Gratuito",funcao:"Organização de conhecimento com IA",
      quandoUsar:"Organizar conhecimento, estudo, documentação",
      pontosFortes:"Organiza documentos e gera resumos",
      limitacoes:"Requer upload manual dos documentos",
      comoAjudaT11:"Central de conhecimento da empresa",
      casosReais:"Organizar contratos e fichas técnicas",nivel:"Fácil"}),
     criarFerramenta({nome:"Midjourney",custo:"Premium",funcao:"Geração de imagens artísticas",
      quandoUsar:"Conceitos visuais, moodboards",
      pontosFortes:"Qualidade visual altíssima",
      limitacoes:"Só em inglês e sem controle fino de texto",
      comoAjudaT11:"Criar conceitos visuais pra linha casual",
      casosReais:"Moodboard de uma nova coleção",nivel:"Médio"}),
     criarFerramenta({nome:"Flux",custo:"Baixo custo",funcao:"Geração de imagens open-source",
      quandoUsar:"Alternativa mais barata ao Midjourney",
      pontosFortes:"Rápido e customizável",
      limitacoes:"Qualidade um pouco inferior em alguns casos",
      comoAjudaT11:"Gerar imagens de produto rapidamente",
      casosReais:"Mockup rápido de uma camisa nova",nivel:"Médio"}),
     criarFerramenta({nome:"ElevenLabs",custo:"Baixo custo",funcao:"Narração e clonagem de voz",
      quandoUsar:"Áudios, locução, vídeos",
      pontosFortes:"Voz sintética muito natural",
      limitacoes:"Plano gratuito tem limite de caracteres",
      comoAjudaT11:"Narrar vídeos promocionais",
      casosReais:"Narração de Reels de lançamento",nivel:"Fácil"}),
     criarFerramenta({nome:"CapCut AI",custo:"Gratuito",funcao:"Edição de vídeo com IA",
      quandoUsar:"Legendas, Reels, TikTok, Shorts",
      pontosFortes:"Fácil de usar, legenda automática",
      limitacoes:"Recursos avançados de edição são limitados",
      comoAjudaT11:"Editar vídeos de vendas rapidamente",
      casosReais:"Reels de lançamento de camisa nova",nivel:"Fácil"}),
     criarFerramenta({nome:"Canva AI",custo:"Gratuito",funcao:"Design gráfico com IA",
      quandoUsar:"Posts, paletas, mockups",
      pontosFortes:"Templates prontos e fácil de usar",
      limitacoes:"Menos flexível que um editor profissional",
      comoAjudaT11:"Criar posts e stories rapidamente",
      casosReais:"Posts diários do Instagram da T11",nivel:"Fácil"})]),
  criarModuloAcademia("Meta Ads",[criarAula("Introdução a Meta Ads")]),
  criarModuloAcademia("TikTok Ads",[criarAula("Introdução a TikTok Ads")]),
  criarModuloAcademia("Google Ads",[criarAula("Introdução a Google Ads")]),
  criarModuloAcademia("Landing Pages",[criarAula("Introdução a Landing Pages")]),
  criarModuloAcademia("Checkout",[criarAula("Introdução a Checkout")]),
  criarModuloAcademia("Dados",[criarAula("Introdução a Dados")]),
  criarModuloAcademia("Financeiro",[criarAula("Introdução ao Financeiro")]),
  criarModuloAcademia("Gestão",[criarAula("Introdução a Gestão")]),
  criarModuloAcademia("Escala",[criarAula("Introdução a Escala")]),
  criarModuloAcademia("SaaS",[criarAula("Introdução a SaaS")]),
];
const NIVEIS_ACADEMIA=[
  {min:0,titulo:"Iniciante"},{min:200,titulo:"Aprendiz"},{min:500,titulo:"Empresário em Formação"},
  {min:1000,titulo:"Empresário Estruturado"},{min:2000,titulo:"Empresário Estratégico"},
  {min:4000,titulo:"Empresário Mestre"},
];
function calcularNivelAcademia(xp){
  let atual=NIVEIS_ACADEMIA[0],idx=0;
  for(let i=0;i<NIVEIS_ACADEMIA.length;i++){if(xp>=NIVEIS_ACADEMIA[i].min){atual=NIVEIS_ACADEMIA[i];idx=i;}}
  const prox=NIVEIS_ACADEMIA[idx+1];
  const progresso=prox?Math.round(((xp-atual.min)/(prox.min-atual.min))*100):100;
  return{titulo:atual.titulo,indice:idx,progresso,proximoMin:prox?prox.min:null};
}
// Contabiliza um dia de estudo (mantém sequência se foi ontem, reseta se pulou um dia).
function registrarEstudoAcademia(academia){
  const hj=hoje();
  if(academia.ultimoEstudo===hj)return academia;
  const ontem=(()=>{const d=new Date();d.setDate(d.getDate()-1);return isoLocal(d);})();
  const dias=academia.ultimoEstudo===ontem?(academia.diasConsecutivos||0)+1:1;
  return{...academia,diasConsecutivos:dias,ultimoEstudo:hj};
}

const DB0={produtos:[],pedidos:[],caixa:[],tarefas:[],pedidosFornecedor:[],clientes:[],
  academia:{xp:0,diasConsecutivos:0,ultimoEstudo:null,tempoTotalMin:0,modulos:TRILHA_ACADEMIA_BASE},
  meta:{pedidos:5,receita:0,lucro:200,posts:0,futebol:0,versao:2},
  centralComando:{missao:"Conseguir pelo menos 1 venda hoje",
    filaAcoes:["Postar camisa do Bahia às 19h","Conferir pagamentos pendentes","Atualizar estoque"],
    objetivoAtivoId:null},
  // Índice segue Date.getDay(): 0=Domingo ... 6=Sábado.
  // Guardado no db (não hardcoded no componente) pra poder virar editável no futuro
  // sem precisar reescrever a tela — só trocar esses textos.
  calendarioComercial:["Escolhas da Semana","Lançamentos (Bahia e Vitória)","Bahia","Vitória",
    "Internacionais","Seleções","NBA + Retrôs"],
  // Check-in Diário: um registro por data (chave "YYYY-MM-DD"), guardado à parte
  // pra poder virar base de gráficos/indicadores futuros sem migrar nada.
  checkins:{},
  // Ecossistema: novas fontes de renda além das camisas, organizadas por projeto
  // e etapas. "Camisas T11" fica registrada aqui só como referência (já ativa,
  // é este próprio app) — as etapas de verdade são dos projetos novos.
  ecossistema:{projetos:[
    {id:1,nome:"Camisas T11 (atual)",
      descricao:"Núcleo do negócio — venda de camisas de time. Já em operação através deste app, sem pendências aqui.",
      status:"Ativo",etapas:[]},
    {id:2,nome:"App SaaS — Sistema para Revendedores",
      descricao:"Uma cópia do JFControl licenciada por mensalidade para outros lojistas que também vendem camisa de time.",
      status:"Planejamento",etapas:[
        {id:1,titulo:"Definir modelo de mensalidade e planos",feita:false},
        {id:2,titulo:"Adaptar sistema para múltiplos clientes (multi-tenant)",feita:false},
        {id:3,titulo:"Criar página de vendas do SaaS",feita:false},
        {id:4,titulo:"Buscar clientes piloto",feita:false},
        {id:5,titulo:"Lançar oficialmente",feita:false},
      ]},
    {id:3,nome:"Linha Casual (DTF)",
      descricao:"Roupas casuais com estampa DTF com tema futebol — camisetas, moletons e afins.",
      status:"Planejamento",etapas:[
        {id:1,titulo:"Definir fornecedor de estampa DTF",feita:false},
        {id:2,titulo:"Criar identidade visual da linha",feita:false},
        {id:3,titulo:"Produzir lote piloto",feita:false},
        {id:4,titulo:"Definir preço e catálogo inicial",feita:false},
      ]},
    {id:4,nome:"Marketing e Presença Digital",
      descricao:"Estrutura de divulgação compartilhada entre o SaaS e a Linha Casual.",
      status:"Planejamento",etapas:[
        {id:1,titulo:"Criar site profissional",feita:false},
        {id:2,titulo:"Criar perfil Instagram profissional",feita:false},
        {id:3,titulo:"Criar perfil no TikTok",feita:false},
        {id:4,titulo:"Rodar anúncios no Instagram",feita:false},
        {id:5,titulo:"Rodar anúncios no TikTok",feita:false},
      ]},
  ]},
  nextId:100};

// Mapeia status antigos para os status atuais do app, sem perder nenhum pedido
const STATUS_MIGRACAO={
  "Produzir":"A Fazer","produzir":"A Fazer",
  "Entregar":"Pedido Feito","entregar":"Pedido Feito",
  "Enviado":"Entregue","enviado":"Entregue",
  "Atrasado":"A Fazer","atrasado":"A Fazer",
};
function migrarDB(db){
  const out={...DB0,...db};
  out.pedidos=(out.pedidos||[]).map(p=>({
    ...p,
    status: STATUS_MIGRACAO[p.status]||p.status||"A Fazer",
  }));
  out.caixa=out.caixa||[];
  out.clientes=Array.isArray(out.clientes)?out.clientes.map(c=>c.estagioComercial?c:
    {...c,estagioComercial:pedidosDoCliente(c,out.pedidos||[]).length>0?"Cliente":"Interessado"}):[];
  if(!out.academia||!Array.isArray(out.academia.modulos)){
    out.academia={...DB0.academia};
  } else {
    const nomesExistentes=out.academia.modulos.map(m=>m.nome);
    const faltantes=TRILHA_ACADEMIA_BASE.filter(m=>!nomesExistentes.includes(m.nome));
    out.academia={xp:out.academia.xp||0,diasConsecutivos:out.academia.diasConsecutivos||0,
      ultimoEstudo:out.academia.ultimoEstudo||null,tempoTotalMin:out.academia.tempoTotalMin||0,
      modulos:[...out.academia.modulos,...faltantes]};
  }
  // Migra tarefas do formato antigo (feita/prioridade/data) pro novo modelo do Work
  // (status/urgência/prazo/categoria/responsável), remapeia áreas antigas pro novo
  // conjunto fixo de 7 áreas, e garante o campo de recorrência em tarefas antigas.
  out.tarefas=(out.tarefas||[]).map(t=>{
    let novo=t;
    if(!STATUS_WORK.includes(t.status)){
      novo={
        id:t.id,titulo:t.titulo||"",descricao:t.descricao||"",
        categoria:MAP_CATEGORIA_TAREFA_ANTIGA[t.categoria]||"Operacional",
        urgencia:t.prioridade==="Alta"?"Alta":t.prioridade==="Baixa"?"Baixa":"Média",
        prazo:t.data||hoje(),
        status:t.feita?"Concluído":"Pendente",
        responsavel:t.responsavel||"",
      };
    }
    if(!CATEGORIAS_WORK.includes(novo.categoria)){
      novo={...novo,categoria:MAP_AREA_WORK_V1_V2[novo.categoria]||"Operacional"};
    }
    if(!RECORRENCIAS_WORK.includes(novo.recorrencia)){
      novo={...novo,recorrencia:"Nenhuma",recorrenciaDias:novo.recorrenciaDias||null};
    }
    // Campos novos (objetivo, projeto relacionado, favorito, override de Central,
    // próxima ação, histórico) — tarefa antiga que nunca teve isso ganha o padrão.
    if(novo.historico===undefined){
      novo={...novo,objetivo:novo.objetivo||"",projetoRelacionado:novo.projetoRelacionado||"",
        favorito:!!novo.favorito,mostrarNaCentral:!!novo.mostrarNaCentral,proximaAcao:novo.proximaAcao||"",
        observacoes:novo.observacoes||"",etapas:novo.etapas||[],
        historico:[{data:novo.criadoEm||hoje(),texto:"Atividade criada"}]};
    }
    return novo;
  });
  // Seed único: projeto "Reativação do Grupo", pedido explicitamente pelo
  // Fabrício. Usa o mesmo sistema de Objetivo/Etapas do Work — não cria nada
  // paralelo. Roda só uma vez (confere por origemKey antes de criar).
  if(!out.tarefas.some(t=>t.origemKey==="seed-reativacao-grupo")){
    const proxId=(out.tarefas.reduce((m,t)=>Math.max(m,t.id),0)||out.nextId||100)+1;
    const et=(id,titulo,porque)=>({id,titulo,porque,concluida:false});
    out.tarefas=[...out.tarefas,{
      id:proxId,titulo:"📣 Reativação do Grupo",
      descricao:"Transformar o grupo do WhatsApp de vitrine parada em canal de vendas de verdade.",
      objetivo:"Interação → Interesse → Conversa → Venda → Pós-venda → Recompra",
      categoria:"Marketing",urgencia:"Alta",prazo:hoje(),status:"Pendente",responsavel:"",
      recorrencia:"Nenhuma",recorrenciaDias:null,projetoRelacionado:"",mostrarNaCentral:false,
      favorito:false,proximaAcao:"",observacoes:"",criadoEm:hoje(),origemKey:"seed-reativacao-grupo",
      historico:[{data:hoje(),texto:"Objetivo criado"}],
      etapas:[
        et(1,"Criar enquete de futebol","Enquete é o jeito mais fácil de fazer alguém parado interagir"),
        et(2,"Criar batalha (times/jogadores)","Batalha gera comentário e engajamento maior que post comum"),
        et(3,"Publicar conteúdo de futebol","Mantém o grupo vivo entre uma venda e outra"),
        et(4,"Publicar produto relacionado ao assunto","Conecta o interesse por futebol com o que você vende"),
        et(5,"Identificar pessoas interessadas","Sem saber quem reagiu, não tem quem abordar depois"),
        et(6,"Fazer follow-up no privado","A venda acontece na conversa individual, não no grupo"),
        et(7,"Registrar interessados no CRM","Se não registrar, esquece e perde a venda depois"),
        et(8,"Registrar vendas geradas","É o que prova se a ação de marketing funcionou"),
        et(9,"Avaliar resultado","Decide se repete a mesma tática ou tenta outra"),
      ],
    }];
  }
  out.pedidosFornecedor=out.pedidosFornecedor||[];
  // Meta antiga (10 pedidos, R$ 600) é guardada e trocada pela atual uma única vez.
  if(out.meta?.versao!==2){
    if(db.meta)out.metaAnterior=db.meta;
    out.meta={...DB0.meta};
  }
  out.centralComando={...DB0.centralComando,...(out.centralComando||{})};
  // Compat: quem já tinha "próxima ação" como texto único (versão anterior) migra
  // automaticamente para a fila, sem perder o que já estava escrito. Só usa o valor
  // padrão quando a fila nunca existiu — fila vazia por ter concluído tudo é válida.
  if(!Array.isArray(out.centralComando.filaAcoes)){
    out.centralComando.filaAcoes=out.centralComando.proximaAcao
      ?[out.centralComando.proximaAcao]:[...DB0.centralComando.filaAcoes];
  }
  delete out.centralComando.proximaAcao;
  if(!Array.isArray(out.calendarioComercial)||out.calendarioComercial.length!==7){
    out.calendarioComercial=[...DB0.calendarioComercial];
  }
  out.checkins=(out.checkins&&typeof out.checkins==="object"&&!Array.isArray(out.checkins))?out.checkins:{};
  out.ecossistema=(out.ecossistema&&Array.isArray(out.ecossistema.projetos))?out.ecossistema:DB0.ecossistema;
  out.nextId=out.nextId||100;
  return out;
}

const dbVazio=()=>JSON.parse(JSON.stringify(DB0));
function loadDB(){return carregar(localStorage,dbVazio,d=>migrar(migrarDB(d)));}
const INP={width:"100%",padding:"9px 12px",border:"1px solid #d1d5db",borderRadius:8,fontSize:13,
  color:"#111",background:"#fff",boxSizing:"border-box",outline:"none",fontFamily:"inherit"};
const LBL={fontSize:11,fontWeight:700,color:"#6b7280",textTransform:"uppercase",
  letterSpacing:"0.5px",display:"block",marginBottom:5};
const TH={textAlign:"left",padding:"9px 14px",fontSize:11,color:"#6b7280",fontWeight:700,
  textTransform:"uppercase",letterSpacing:"0.5px",borderBottom:"1px solid #e5e7eb",
  whiteSpace:"nowrap",background:"#fafafa"};
const TD={padding:"11px 14px",borderBottom:"1px solid #f5f5f5",fontSize:13,
  color:"#374151",verticalAlign:"middle"};
// Variantes compactas — usadas em tabelas mais densas (ex: prévia de pedidos do Dashboard),
// pra caber mais colunas sem precisar de rolagem lateral
const TDSM_TH={textAlign:"left",padding:"8px 10px",fontSize:10.5,color:"#6b7280",fontWeight:700,
  textTransform:"uppercase",letterSpacing:"0.4px",borderBottom:"1px solid #e5e7eb",
  whiteSpace:"nowrap",background:"#fafafa"};
const TDSM={padding:"9px 10px",borderBottom:"1px solid #f5f5f5",fontSize:12.5,
  color:"#374151",verticalAlign:"middle"};

function Inp({style:styleOverride,...p}){return <input style={{...INP,...styleOverride}} {...p}/>;}
function Sel({children,...p}){return <select style={INP} {...p}>{children}</select>;}

function Btn({children,v="primary",onClick,disabled,style:sx}){
  const [h,setH]=useState(false);
  const V={
    primary:{background:"#111",color:"#fff",border:"none"},
    sec:{background:"#fff",color:"#374151",border:"1px solid #d1d5db"},
    sm:{background:"#f9fafb",color:"#374151",border:"1px solid #e5e7eb",padding:"5px 10px",fontSize:12},
    danger:{background:"#fef2f2",color:"#dc2626",border:"1px solid #fecaca",padding:"5px 10px",fontSize:12},
  };
  return(
    <button onClick={onClick} disabled={disabled} onMouseEnter={()=>setH(true)} onMouseLeave={()=>setH(false)}
      style={{padding:"9px 18px",borderRadius:8,cursor:disabled?"not-allowed":"pointer",fontWeight:700,
        fontSize:13,fontFamily:"inherit",display:"inline-flex",alignItems:"center",gap:6,
        transition:"all 0.15s",transform:h&&!disabled?"translateY(-1px)":"none",
        boxShadow:h&&!disabled?"0 4px 12px rgba(0,0,0,0.12)":"none",
        opacity:disabled?0.6:1,...V[v],...sx}}>
      {children}
    </button>
  );
}

function Badge({status,estoque}){
  const s2=estoque?"Estoque":status;
  const c=ST_STYLE[s2]||{bg:"#f3f4f6",fg:"#374151",bd:"#d1d5db"};
  return<span style={{background:c.bg,color:c.fg,border:`1px solid ${c.bd}`,
    padding:"3px 10px",borderRadius:20,fontSize:11,fontWeight:700,whiteSpace:"nowrap"}}>{s2}</span>;
}

function MargBadge({marg}){
  const bg=marg>=30?"#f0fdf4":marg>=15?"#fefce8":"#fef2f2";
  const fg=marg>=30?"#16a34a":marg>=15?"#ca8a04":"#dc2626";
  return<span style={{background:bg,color:fg,padding:"2px 8px",borderRadius:20,fontSize:11,fontWeight:700}}>{pct(marg)}</span>;
}

function Tag({children,tone="neutro"}){
  const T={
    neutro:{bg:"#f3f4f6",fg:"#6b7280"},
    roxo:{bg:"#f5f3ff",fg:"#7c3aed"},
    vermelho:{bg:"#fef2f2",fg:"#dc2626"},
    verde:{bg:"#f0fdf4",fg:"#16a34a"},
  }[tone];
  return<span style={{background:T.bg,color:T.fg,padding:"2px 8px",borderRadius:6,
    fontSize:11,fontWeight:600,whiteSpace:"nowrap",display:"inline-flex",alignItems:"center"}}>{children}</span>;
}


function HRow({children,onClick}){
  const [h,setH]=useState(false);
  return<tr onMouseEnter={()=>setH(true)} onMouseLeave={()=>setH(false)} onClick={onClick}
    style={{background:h?"#f9fafb":"#fff",transition:"background 0.12s",cursor:onClick?"pointer":"default"}}>{children}</tr>;
}

function HCard({children,style:sx,color,onClick}){
  const [h,setH]=useState(false);
  return(
    <div onMouseEnter={()=>setH(true)} onMouseLeave={()=>setH(false)} onClick={onClick}
      style={{background:"#fff",border:"1px solid #e5e7eb",
        borderLeft:color?`4px solid ${color}`:"1px solid #e5e7eb",borderRadius:10,
        padding:"16px 18px",transition:"all 0.18s",transform:h?"translateY(-2px)":"none",
        boxShadow:h?"0 8px 24px rgba(0,0,0,0.1)":"0 1px 3px rgba(0,0,0,0.04)",
        cursor:onClick?"pointer":"default",...sx}}>
      {children}
    </div>
  );
}

function KPI({label,value,sub,color,dark}){
  const [h,setH]=useState(false);
  return(
    <div onMouseEnter={()=>setH(true)} onMouseLeave={()=>setH(false)}
      style={{background:dark?"#111":"#fff",border:dark?"none":"1px solid #e5e7eb",borderRadius:10,
        padding:"16px 18px",transition:"all 0.18s",transform:h?"translateY(-2px)":"none",
        boxShadow:h?"0 8px 24px rgba(0,0,0,0.12)":dark?"0 2px 8px rgba(0,0,0,0.3)":"0 1px 3px rgba(0,0,0,0.04)",
        cursor:"default",textAlign:"left"}}>
      <div style={{fontSize:11,color:dark?"rgba(255,255,255,0.45)":"#9ca3af",fontWeight:700,
        textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:8,textAlign:"left"}}>{label}</div>
      <div style={{fontSize:20,fontWeight:700,color:dark?"#fff":(color||"#111"),letterSpacing:"-0.3px",
        textAlign:"left"}}>{value}</div>
      {sub&&<div style={{fontSize:11,color:dark?"rgba(255,255,255,0.3)":"#9ca3af",marginTop:4,textAlign:"left"}}>{sub}</div>}
    </div>
  );
}

function Prog({value,max,color="#111"}){
  const p=max>0?Math.min(100,Math.max(0,(value/max)*100)):0;
  return(
    <div style={{height:6,background:"#f3f4f6",borderRadius:3,overflow:"hidden",margin:"6px 0 2px"}}>
      <div style={{width:`${p}%`,height:"100%",background:color,borderRadius:3,transition:"width 0.5s"}}/>
    </div>
  );
}

function Tabs({options,value,onChange}){
  return(
    <div style={{display:"flex",gap:5,flexWrap:"wrap"}}>
      {options.map(({k,l})=>(
        <button key={k} onClick={()=>onChange(k)}
          style={{padding:"7px 14px",borderRadius:20,border:`1px solid ${value===k?"#111":"#d1d5db"}`,
            background:value===k?"#111":"#fff",color:value===k?"#fff":"#374151",
            cursor:"pointer",fontSize:12,fontWeight:value===k?700:400,fontFamily:"inherit",transition:"all 0.15s"}}>
          {l}
        </button>
      ))}
    </div>
  );
}

function Modal({title,onClose,children,wide}){
  useEffect(()=>{const h=e=>e.key==="Escape"&&onClose();window.addEventListener("keydown",h);return()=>window.removeEventListener("keydown",h);},[onClose]);
  return(
    <div onClick={onClose} style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",
      display:"flex",alignItems:"center",justifyContent:"center",zIndex:9999,padding:16}}>
      <div onClick={e=>e.stopPropagation()} style={{background:"#fff",borderRadius:14,padding:28,
        width:wide?680:520,maxWidth:"95vw",maxHeight:"90vh",overflowY:"auto",
        boxShadow:"0 25px 60px rgba(0,0,0,0.2)"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:22}}>
          <h2 style={{fontSize:17,fontWeight:800,color:"#111",margin:0}}>{title}</h2>
          <button onClick={onClose} style={{border:"none",background:"none",cursor:"pointer",fontSize:24,color:"#9ca3af"}}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Field({label,children,half,third}){
  const flex=third?"0 0 calc(33.3% - 8px)":half?"0 0 calc(50% - 6px)":"1 1 100%";
  return<div style={{flex,minWidth:0,marginBottom:14}}><label style={LBL}>{label}</label>{children}</div>;
}

function MBtns({onClose,onSave,label="Salvar"}){
  return(
    <div style={{display:"flex",gap:8,justifyContent:"flex-end",marginTop:12,paddingTop:16,borderTop:"1px solid #f3f4f6"}}>
      <Btn v="sec" onClick={onClose}>Cancelar</Btn>
      <Btn onClick={onSave}>{label}</Btn>
    </div>
  );
}

function InfoBox({items}){
  return(
    <div style={{background:"#f9fafb",border:"1px solid #e5e7eb",borderRadius:10,
      padding:"12px 16px",marginBottom:14,display:"flex",gap:20,flexWrap:"wrap"}}>
      {items.map(({label,value,color})=>(
        <div key={label}>
          <div style={{fontSize:10,color:"#9ca3af",fontWeight:700,textTransform:"uppercase",letterSpacing:"0.5px"}}>{label}</div>
          <div style={{fontSize:16,fontWeight:800,color:color||"#111",marginTop:2}}>{value}</div>
        </div>
      ))}
    </div>
  );
}

function Section({title,action,children}){
  return(
    <div style={{background:"#fff",border:"1px solid #e5e7eb",borderRadius:12,padding:20,marginBottom:16}}>
      {(title||action)&&(
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16}}>
          {title&&<div style={{fontWeight:800,fontSize:15,color:"#111"}}>{title}</div>}
          {action}
        </div>
      )}
      {children}
    </div>
  );
}

function Empty({msg,icon="📭"}){
  return<div style={{textAlign:"center",padding:"40px 20px",color:"#9ca3af"}}>
    <div style={{fontSize:32,marginBottom:10}}>{icon}</div>
    <div style={{fontSize:13}}>{msg}</div>
  </div>;
}

function Alert({type,children}){
  const s={warning:{bg:"#fffbeb",bd:"#f59e0b",fg:"#92400e"},
    error:{bg:"#fef2f2",bd:"#dc2626",fg:"#7f1d1d"},
    success:{bg:"#f0fdf4",bd:"#16a34a",fg:"#14532d"}}[type]||{bg:"#eff6ff",bd:"#2563eb",fg:"#1e3a5f"};
  return<div style={{background:s.bg,border:`1px solid ${s.bd}`,borderLeft:`4px solid ${s.bd}`,
    borderRadius:10,padding:"10px 16px",marginBottom:16,fontSize:13,color:s.fg,
    display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>{children}</div>;
}

// ── FORMULÁRIOS ──────────────────────────────────────────────
function FormPedido({inicial,produtos,onSave,onClose}){
  const vz={data:hoje(),cliente:"",telefone:"",captacao:"",time:"",ano:new Date().getFullYear(),
    uniforme:"Uniforme 1",tamanho:"M",qtd:1,paraEstoque:false,vendaEstoque:false,produtoEstoqueId:null,
    precoVenda:0,valorRecebido:0,custoProduto:0,custoTaxa:0,status:"Reservado",obs:""};
  const [f,setF]=useState(inicial?{...vz,...inicial}:vz);
  const s=(k,v)=>setF(p=>({...p,[k]:v}));const n=(k,v)=>s(k,parseFloat(v)||0);
  const fill=t=>{const pd=produtos.find(x=>x.time===t);
    if(pd)setF(x=>({...x,time:t,custoProduto:pd.custoProduto,custoTaxa:pd.custoTaxa,precoVenda:pd.precoVenda,tamanho:pd.tamanho}));
    else s("time",t);};
  const estoqueDisponivel=produtos.filter(p=>p.qtd>0||p.id===inicial?.produtoEstoqueId);
  const produtoSel=f.produtoEstoqueId?produtos.find(p=>p.id===f.produtoEstoqueId):null;
  const selecionarProdutoEstoque=id=>{
    const pd=produtos.find(p=>String(p.id)===String(id));
    if(!pd)return;
    setF(x=>({...x,produtoEstoqueId:pd.id,time:pd.time||pd.nome,ano:pd.ano,uniforme:pd.uniforme,
      tamanho:pd.tamanho,custoProduto:pd.custoProduto,custoTaxa:pd.custoTaxa,
      precoVenda:pd.precoVenda||x.precoVenda,qtd:1}));
  };
  const v=r((f.precoVenda||0)*(f.qtd||1));const c=r(((f.custoProduto||0)+(f.custoTaxa||0))*(f.qtd||1));
  const l=r(v-c);const sb=r(v-(f.valorRecebido||0));const mg=v>0?r((l/v)*100):0;
  const times=[...new Set([...produtos.map(p=>p.time||p.nome).filter(Boolean),...TIMES])];
  const sep=(titulo)=><div style={{width:"100%",borderTop:"1px solid #f3f4f6",paddingTop:4,marginTop:4,
    marginBottom:-4,fontSize:10,fontWeight:800,color:"#9ca3af",letterSpacing:"0.8px",
    textTransform:"uppercase"}}>{titulo}</div>;
  return(<>
    {/* Toggles de Estoque — sempre visíveis no topo, excludentes entre si */}
    <div style={{display:"flex",flexWrap:"wrap",gap:8,marginBottom:8}}>
      <div onClick={()=>setF(x=>({...x,paraEstoque:!x.paraEstoque,vendaEstoque:false,produtoEstoqueId:null}))}
        style={{flex:"1 1 260px",display:"flex",alignItems:"center",
        gap:12,padding:"12px 16px",borderRadius:10,cursor:"pointer",
        background:f.paraEstoque?"#f0fdf4":"#fafafa",border:`2px solid ${f.paraEstoque?"#16a34a":"#e5e7eb"}`,
        transition:"all 0.2s"}}>
        <div style={{width:42,height:22,borderRadius:11,background:f.paraEstoque?"#16a34a":"#d1d5db",
          position:"relative",flexShrink:0,transition:"all 0.2s"}}>
          <div style={{width:18,height:18,borderRadius:"50%",background:"#fff",position:"absolute",
            top:2,left:f.paraEstoque?22:2,transition:"all 0.2s",boxShadow:"0 1px 3px rgba(0,0,0,0.2)"}}/>
        </div>
        <div>
          <div style={{fontSize:13,fontWeight:700,color:f.paraEstoque?"#15803d":"#374151"}}>
            📦 Pedido para Estoque
          </div>
          <div style={{fontSize:11,color:f.paraEstoque?"#16a34a":"#9ca3af",marginTop:1}}>
            {f.paraEstoque?"Não conta nas métricas de vendas":"Ativar se é reposição, não venda"}
          </div>
        </div>
      </div>
      <div onClick={()=>setF(x=>({...x,vendaEstoque:!x.vendaEstoque,paraEstoque:false,
        status:!x.vendaEstoque?"Entregue":x.status}))}
        style={{flex:"1 1 260px",display:"flex",alignItems:"center",
        gap:12,padding:"12px 16px",borderRadius:10,cursor:"pointer",
        background:f.vendaEstoque?"#faf7f8":"#fafafa",border:`2px solid ${f.vendaEstoque?"#5c1c2d":"#e5e7eb"}`,
        transition:"all 0.2s"}}>
        <div style={{width:42,height:22,borderRadius:11,background:f.vendaEstoque?"#5c1c2d":"#d1d5db",
          position:"relative",flexShrink:0,transition:"all 0.2s"}}>
          <div style={{width:18,height:18,borderRadius:"50%",background:"#fff",position:"absolute",
            top:2,left:f.vendaEstoque?22:2,transition:"all 0.2s",boxShadow:"0 1px 3px rgba(0,0,0,0.2)"}}/>
        </div>
        <div>
          <div style={{fontSize:13,fontWeight:700,color:f.vendaEstoque?"#5c1c2d":"#374151"}}>
            🏷️ Vender do Estoque
          </div>
          <div style={{fontSize:11,color:f.vendaEstoque?"#8a4a5c":"#9ca3af",marginTop:1}}>
            {f.vendaEstoque?"Desconta a camisa escolhida do estoque":"Ativar se a camisa já está pronta, no estoque"}
          </div>
        </div>
      </div>
    </div>
    <div style={{display:"flex",flexWrap:"wrap",gap:12}}>
      {sep("Pedido")}
      <Field label="Data" third><Inp type="date" value={f.data} onChange={e=>s("data",e.target.value)}/></Field>
      {!f.paraEstoque&&<Field label="Status" third><Sel value={f.status} onChange={e=>s("status",e.target.value)}>{[...new Set([...ST_PEDIDO_FORM,f.status])].map(st=><option key={st}>{st}</option>)}</Sel></Field>}
      <div style={{flex:"0 0 calc(33.3% - 8px)"}}/>

      {!f.paraEstoque&&<>{sep("Cliente")}
        <Field label="Nome do Cliente" half><Inp value={f.cliente} onChange={e=>s("cliente",e.target.value)} placeholder="Nome completo" autoFocus/></Field>
        <Field label="Telefone" half><Inp value={f.telefone||""} onChange={e=>s("telefone",e.target.value)} placeholder="(xx) xxxxx-xxxx"/></Field>
        <Field label="Local de Captação"><Inp value={f.captacao||""} onChange={e=>s("captacao",e.target.value)} placeholder="ex: Instagram, WhatsApp, Loja física, Indicação..."/></Field>
      </>}

      {sep("Produto")}
      {f.vendaEstoque?(<>
        <Field label="Escolher camisa">
          <Sel value={f.produtoEstoqueId||""} onChange={e=>selecionarProdutoEstoque(e.target.value)}>
            <option value="">Selecione...</option>
            {estoqueDisponivel.map(p=>
              <option key={p.id} value={p.id}>
                {p.time||p.nome}{p.ano?` ${p.ano}`:""} · {p.uniforme} · {p.tamanho}{p.cor?` · ${p.cor}`:""} ({p.qtd} disp.)
              </option>)}
          </Sel>
          {produtoSel&&<div style={{fontSize:11,color:"#9ca3af",marginTop:4}}>{produtoSel.qtd} disponíveis em estoque</div>}
        </Field>
        <Field label="Quantidade" third>
          <Inp type="number" min="1" max={produtoSel?produtoSel.qtd:1} value={f.qtd}
            onChange={e=>n("qtd",Math.max(1,Math.min(parseInt(e.target.value)||1,produtoSel?produtoSel.qtd:1)))}/>
        </Field>
      </>):(<>
        <Field label="Time / Camisa" half>
          <Inp list="lst-tp" value={f.time} onChange={e=>fill(e.target.value)} placeholder="ex: Vitória Rubro Negra" autoFocus={!!f.paraEstoque}/>
          <datalist id="lst-tp">{times.map(t=><option key={t} value={t}/>)}</datalist>
        </Field>
        <Field label="Ano" third><Inp type="number" min="2000" max="2099" value={f.ano||new Date().getFullYear()} onChange={e=>s("ano",parseInt(e.target.value)||new Date().getFullYear())}/></Field>
        <Field label="Uniforme" third><Sel value={f.uniforme} onChange={e=>s("uniforme",e.target.value)}>{UNIFORMES.map(u=><option key={u}>{u}</option>)}</Sel></Field>
        <Field label="Tamanho" half><Sel value={f.tamanho} onChange={e=>s("tamanho",e.target.value)}>{TAMANHOS.map(t=><option key={t}>{t}</option>)}</Sel></Field>
      </>)}

      {sep("Financeiro")}
      <Field label="Custo Produto" half><Inp type="number" min="0" step="0.01" value={f.custoProduto} disabled={f.vendaEstoque}
        style={f.vendaEstoque?{background:"#fafafa",color:"#9ca3af"}:undefined} onChange={e=>n("custoProduto",e.target.value)}/></Field>
      <Field label="Custo Taxa" half><Inp type="number" min="0" step="0.01" value={f.custoTaxa} disabled={f.vendaEstoque}
        style={f.vendaEstoque?{background:"#fafafa",color:"#9ca3af"}:undefined} onChange={e=>n("custoTaxa",e.target.value)}/></Field>
      {!f.paraEstoque&&<>
        <Field label="Preço de Venda" half><Inp type="number" min="0" step="0.01" value={f.precoVenda} onChange={e=>n("precoVenda",e.target.value)}/></Field>
        <Field label="Valor Recebido (R$)" half><Inp type="number" min="0" step="0.01" value={f.valorRecebido} onChange={e=>n("valorRecebido",e.target.value)} placeholder="0"/></Field>
      </>}

      {sep("Observação")}
      <Field label="Observação"><Inp value={f.obs} onChange={e=>s("obs",e.target.value)} placeholder="ex: parcelado, entrega especial, presente..."/></Field>
    </div>
    {!f.paraEstoque&&<InfoBox items={[
      {label:"Total Vendido",value:brl(v)},
      {label:"Recebido",value:brl(f.valorRecebido||0),color:"#16a34a"},
      {label:"Saldo Pendente",value:brl(sb),color:sb>0?"#dc2626":"#16a34a"},
      {label:"Custo Total",value:brl(c),color:"#dc2626"},
      {label:"Lucro",value:brl(l),color:l>=0?"#16a34a":"#dc2626"},
      {label:"Margem",value:pct(mg),color:mg>=30?"#16a34a":mg>=15?"#ca8a04":"#dc2626"},
    ]}/>}
    <MBtns onClose={onClose} onSave={()=>{
      if(!f.paraEstoque&&!f.cliente.trim())return alert("Informe o cliente ou ative 'Pedido para Estoque'.");
      if(f.vendaEstoque&&!f.produtoEstoqueId)return alert("Escolha a camisa do estoque.");
      if(f.vendaEstoque&&produtoSel&&(f.qtd||1)>produtoSel.qtd+(inicial?.vendaEstoque&&inicial.produtoEstoqueId===produtoSel.id&&inicial.status!=="Cancelado"?(inicial.qtd||1):0))return alert("Quantidade maior que o disponível em estoque.");
      if(!f.time.trim())return alert("Informe a camisa.");
      onSave({...f,cliente:f.paraEstoque?"[Estoque]":f.cliente});
    }}/>
  </>);
}

function FormProduto({inicial,onSave,onClose}){
  const vz={time:"Bahia",ano:new Date().getFullYear(),uniforme:"Uniforme 1",tamanho:"M",
    cor:"",qtd:0,custoProduto:45,custoTaxa:5,precoVenda:120,fornecedor:"",feminina:false,retro:false};
  const [f,setF]=useState(inicial?{...vz,...inicial}:vz);
  const s=(k,v)=>setF(p=>({...p,[k]:v}));const n=(k,v)=>s(k,parseFloat(v)||0);
  const ct=r((f.custoProduto||0)+(f.custoTaxa||0));const mg=f.precoVenda>0?r(((f.precoVenda-ct)/f.precoVenda)*100):0;
  const sep=(titulo)=><div style={{width:"100%",borderTop:"1px solid #f3f4f6",paddingTop:4,marginTop:4,
    marginBottom:-4,fontSize:10,fontWeight:800,color:"#9ca3af",letterSpacing:"0.8px",
    textTransform:"uppercase"}}>{titulo}</div>;
  return(<>
    <div style={{display:"flex",flexWrap:"wrap",gap:12}}>
      {sep("Identificação")}
      <Field label="Time / Camisa" half>
        <Inp list="lst-te" value={f.time} onChange={e=>s("time",e.target.value)} placeholder="ex: Bahia" autoFocus/>
        <datalist id="lst-te">{TIMES.map(t=><option key={t} value={t}/>)}</datalist>
      </Field>
      <Field label="Ano" third><Inp type="number" min="2000" max="2099" value={f.ano||new Date().getFullYear()} onChange={e=>s("ano",parseInt(e.target.value)||new Date().getFullYear())}/></Field>
      <Field label="Uniforme" third><Sel value={f.uniforme} onChange={e=>s("uniforme",e.target.value)}>{UNIFORMES.map(u=><option key={u}>{u}</option>)}</Sel></Field>
      <Field label="Tamanho" third><Sel value={f.tamanho} onChange={e=>s("tamanho",e.target.value)}>{TAMANHOS.map(t=><option key={t}>{t}</option>)}</Sel></Field>
      <Field label="Cor" third><Inp value={f.cor} onChange={e=>s("cor",e.target.value)} placeholder="ex: Azul"/></Field>
      <Field label="Linha" third>
        <div onClick={()=>s("feminina",!f.feminina)} style={{
          display:"flex",alignItems:"center",justifyContent:"center",gap:6,
          padding:"9px 12px",borderRadius:8,cursor:"pointer",userSelect:"none",height:38,boxSizing:"border-box",
          border:`2px solid ${f.feminina?"#ec4899":"#e5e7eb"}`,
          background:f.feminina?"#fdf2f7":"#fff",
          color:f.feminina?"#be185d":"#6b7280",fontWeight:700,fontSize:13,transition:"all 0.15s"}}>
          {f.feminina?"👚 Feminina":"👕 Masculina"}
        </div>
      </Field>
      <Field label="Modelo" third>
        <div onClick={()=>s("retro",!f.retro)} style={{
          display:"flex",alignItems:"center",justifyContent:"center",gap:6,
          padding:"9px 12px",borderRadius:8,cursor:"pointer",userSelect:"none",height:38,boxSizing:"border-box",
          border:`2px solid ${f.retro?"#b45309":"#e5e7eb"}`,
          background:f.retro?"#fffbeb":"#fff",
          color:f.retro?"#92400e":"#6b7280",fontWeight:700,fontSize:13,transition:"all 0.15s"}}>
          {f.retro?"🕰️ Retrô":"Atual"}
        </div>
      </Field>

      {sep("Estoque")}
      <Field label="Quantidade em Estoque" half><Inp type="number" min="0" value={f.qtd} onChange={e=>n("qtd",e.target.value)}/></Field>

      {sep("Financeiro")}
      <Field label="Custo de Compra (R$)" third><Inp type="number" min="0" step="0.01" value={f.custoProduto} onChange={e=>n("custoProduto",e.target.value)}/></Field>
      <Field label="Custo de Taxa (R$)" third><Inp type="number" min="0" step="0.01" value={f.custoTaxa} onChange={e=>n("custoTaxa",e.target.value)}/></Field>
      <Field label="Preço de Venda (R$)" third><Inp type="number" min="0" step="0.01" value={f.precoVenda} onChange={e=>n("precoVenda",e.target.value)}/></Field>
    </div>
    <InfoBox items={[
      {label:"Custo Total",value:brl(ct),color:"#dc2626"},
      {label:"Lucro Unit.",value:brl(r(f.precoVenda-ct)),color:f.precoVenda-ct>=0?"#16a34a":"#dc2626"},
      {label:"Margem",value:pct(mg),color:mg>=30?"#16a34a":mg>=15?"#ca8a04":"#dc2626"},
    ]}/>
    <MBtns onClose={onClose} onSave={()=>{if(!f.time.trim())return alert("Informe o time.");onSave(f);}}/>
  </>);
}

// ── DASHBOARD ────────────────────────────────────────────────
// ── CENTRAL DE COMANDO — módulo de organização do dia (Dashboard) ──
function CampoEditavel({valor,onSalvar,placeholder}){
  const [editando,setEditando]=useState(false);
  const [v,setV]=useState(valor);
  useEffect(()=>{setV(valor);},[valor]);
  const salvar=()=>{
    const vv=v.trim();
    if(vv&&vv!==valor)onSalvar(vv);
    else setV(valor);
    setEditando(false);
  };
  if(editando){
    return(
      <input autoFocus value={v} placeholder={placeholder}
        onChange={e=>setV(e.target.value)}
        onBlur={salvar}
        onKeyDown={e=>{if(e.key==="Enter")salvar();if(e.key==="Escape"){setV(valor);setEditando(false);}}}
        style={{width:"100%",background:"#2c2838",border:"1px solid #4a4558",borderRadius:6,
          color:"#fff",fontSize:14,padding:"6px 8px",fontFamily:"inherit"}}/>
    );
  }
  return(
    <div onClick={()=>setEditando(true)} style={{display:"flex",alignItems:"center",gap:8,
      cursor:"pointer"}} title="Clique para editar">
      <span style={{fontSize:14,color:"#fff",flex:1}}>{valor}</span>
      <span style={{opacity:0.5,flexShrink:0}}>
        <Ico path={<><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/></>} size={13} color="#a8a5b3"/>
      </span>
    </div>
  );
}
// Resolve a mensagem de "Foco de Hoje" a partir da situação atual da operação.
// Prioridade: atrasado > estoque crítico > em transporte > tudo em dia.
// Extensível: no futuro dá pra entrar aqui cobranças pendentes, campanhas etc,
// sem precisar mexer em nada do componente CentralComando.
// Missão de Hoje: cascata de prioridade comercial. Sempre usa dados reais —
// nunca um número inventado. Ordem: vendas > CRM/follow-up > financeiro > estoque
// > tarefa prioritária do Work > marketing planejado > objetivo manual (último recurso).
function resolverMissaoDeHoje({vendasMes,followUpsPendentes,aguardandoPagamento,estoqueCritico,focoTarefas,temaHoje,missaoManual}){
  const mesNome=(()=>{const n=new Date().toLocaleDateString("pt-BR",{month:"long"});return n.charAt(0).toUpperCase()+n.slice(1);})();
  if(vendasMes===0)return{texto:`Gerar a primeira venda de ${mesNome}`,cor:"#e05c5c",fundo:"#241a1e",icone:"🔴"};
  if(followUpsPendentes>0)return{texto:`Fazer follow-ups pendentes (${followUpsPendentes})`,cor:"#7dd3c0",fundo:"#1a2422",icone:"📣"};
  if(aguardandoPagamento>0)return{texto:`Receber pagamentos pendentes (${aguardandoPagamento})`,cor:"#e6a23c",fundo:"#24201a",icone:"💰"};
  if(estoqueCritico>0)return{texto:`Resolver estoque crítico (${estoqueCritico} ite${estoqueCritico>1?"ns":"m"})`,cor:"#e6a23c",fundo:"#24201a",icone:"⚙️"};
  if(focoTarefas.length>0)return{texto:focoTarefas[0].titulo,cor:COR_URGENCIA_WORK[focoTarefas[0].urgencia]||"#5cd680",fundo:"#1a241d",icone:"🟡"};
  if(temaHoje)return{texto:`Ação de marketing de hoje: ${temaHoje}`,cor:"#5cd680",fundo:"#1a241d",icone:"📣"};
  return{texto:missaoManual||"Definir a próxima ação comercial",cor:"#5cd680",fundo:"#1a241d",icone:"🎯"};
}
function CentralComando({db,setDb,onNavigate,emTransp,atrasados,estoqueCritico,vendasSemana,metaSemana}){
  const pSemana=metaSemana>0?Math.min(100,(vendasSemana/metaSemana)*100):0;
  // A Central não guarda nada próprio — tudo aqui é lido de outro módulo (Work,
  // Pedidos, Estoque, CRM, Metas). Editar acontece nesses módulos, nunca aqui.
  const focoTarefas=ordenarTarefasPorPrioridade(db.tarefas.filter(tarefaMereceAtencao)).slice(0,3);
  const concluirTarefa=t=>setDb(prev=>{
    let tarefas=prev.tarefas.map(x=>x.id===t.id?{...x,status:"Concluído"}:x);
    let nextId=prev.nextId;
    if(t.recorrencia&&t.recorrencia!=="Nenhuma"){
      nextId=nextId+1;
      tarefas=[...tarefas,{...t,id:nextId,status:"Pendente",prazo:proximaOcorrencia(t.prazo,t.recorrencia,t.recorrenciaDias)}];
    }
    return{...prev,tarefas,nextId};
  });
  const comercial=calcularIndicadoresComerciais(db);
  const temaHoje=db.calendarioComercial?.[new Date().getDay()]||"";
  const missao=resolverMissaoDeHoje({vendasMes:comercial.vendasMes,followUpsPendentes:comercial.followUpsPendentes,
    aguardandoPagamento:comercial.aguardandoPagamento,estoqueCritico,focoTarefas,temaHoje,
    missaoManual:db.centralComando.missao});
  const metaLucro=db.meta.lucro||0;
  const faltaMeta=r(metaLucro-comercial.lucroMes);
  const pMeta=metaLucro>0?Math.max(0,Math.min(100,(comercial.lucroMes/metaLucro)*100)):0;
  // Objetivo Ativo: tarefas com etapas viram "objetivos". Só um fica em destaque
  // na Central por vez — o usuário escolhe qual, e só a etapa atual aparece aqui.
  const objetivosDisponiveis=db.tarefas.filter(t=>t.etapas&&t.etapas.length>0);
  const objetivoAtivo=objetivosDisponiveis.find(t=>t.id===db.centralComando.objetivoAtivoId)||null;
  const trocarObjetivo=id=>setDb(prev=>({...prev,centralComando:{...prev.centralComando,
    objetivoAtivoId:id?Number(id):null}}));
  const concluirEtapaAtiva=()=>{
    if(!objetivoAtivo)return;
    const proxima=proximaEtapaPendente(objetivoAtivo.etapas);
    if(!proxima)return;
    setDb(prev=>({...prev,tarefas:prev.tarefas.map(t=>t.id!==objetivoAtivo.id?t:
      {...t,etapas:t.etapas.map(e=>e.id===proxima.id?{...e,concluida:true}:e)})}));
  };
  const [hEmT,setHEmT]=useState(false);const [hAtr,setHAtr]=useState(false);const [hEst,setHEst]=useState(false);
  const linhaPendencia=(label,valor,cor,hover,setHover,onClick)=>(
    <div onClick={onClick} onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)}
      style={{display:"flex",justifyContent:"space-between",alignItems:"center",fontSize:13,
        padding:"5px 6px",borderRadius:6,cursor:"pointer",
        background:hover?"#2c2838":"transparent",transition:"background 0.12s"}}>
      <span style={{color:"#c9c6d3"}}>{label}</span>
      <span style={{fontWeight:700,color:cor}}>{valor}{hover?" →":""}</span>
    </div>
  );
  return(
    <div style={{background:"#0d0d0d",borderRadius:14,padding:"20px 24px"}}>
      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:14}}>
        <span style={{fontSize:15}}>🎯</span>
        <span style={{fontSize:14,fontWeight:700,color:"#d4af37"}}>Central de Comando</span>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:12}}>

        {/* 🎯 Missão de Hoje — sempre no topo, cascata de prioridade comercial */}
        <div style={{background:missao.fundo,borderLeft:`3px solid ${missao.cor}`,borderRadius:10,
          padding:"12px 16px",gridColumn:"1 / -1",display:"flex",alignItems:"center",gap:10}}>
          <span style={{fontSize:16,flexShrink:0}}>{missao.icone}</span>
          <div style={{flex:1}}>
            <div style={{fontSize:11,color:"#a8a5b3",marginBottom:2}}>Missão de hoje</div>
            <div style={{fontSize:14,color:"#fff",fontWeight:600}}>{missao.texto}</div>
          </div>
          {focoTarefas.length>0&&missao.texto===focoTarefas[0].titulo&&
            <button onClick={()=>concluirTarefa(focoTarefas[0])} style={{background:"#274d3a",color:"#7ee0a8",
              border:"none",borderRadius:5,padding:"4px 11px",fontSize:11,fontWeight:700,
              cursor:"pointer",flexShrink:0}}>✓ Concluir</button>}
        </div>

        {/* 🛒 Radar Comercial — a prioridade #1 da operação hoje é vender */}
        <div style={{background:"#1a1416",borderRadius:10,padding:"14px 16px",gridColumn:"1 / -1"}}>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8,
            cursor:"pointer"}} onClick={()=>onNavigate&&onNavigate("crm")}>
            <span style={{fontSize:11,color:"#a8a5b3",textTransform:"uppercase",letterSpacing:"0.4px"}}>
              🛒 Radar Comercial
            </span>
            <span style={{fontSize:10,color:"#6b6878"}}>ver CRM →</span>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:10}}>
            {[["Interessados",comercial.interessados],["Follow-ups",comercial.followUpsPendentes],
              ["Recompras",comercial.recompras],["Aguard. pagamento",comercial.aguardandoPagamento],
              ["Vendas no mês",comercial.vendasMes],["Lucro no mês",brl(comercial.lucroMes)]].map(([lbl,val])=>(
              <div key={lbl}>
                <div style={{fontSize:16,fontWeight:800,color:"#fff"}}>{val}</div>
                <div style={{fontSize:10,color:"#8a8794",marginTop:2}}>{lbl}</div>
              </div>
            ))}
          </div>
        </div>

        {/* 📋 Destaques do Work — até 3 tarefas que merecem atenção agora (Crítica,
            Alta perto do prazo/atrasada, ou marcada manualmente). As demais tarefas
            antigas continuam só no Work, sem dominar a Central. */}
        {focoTarefas.length>0&&(
          <div style={{background:"#1a1416",borderRadius:10,padding:"14px 16px",gridColumn:"1 / -1"}}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8,
              cursor:"pointer"}} onClick={()=>onNavigate&&onNavigate("tarefas")}>
              <span style={{fontSize:11,color:"#a8a5b3",textTransform:"uppercase",letterSpacing:"0.4px"}}>
                📋 Destaques do Work
              </span>
              <span style={{fontSize:10,color:"#6b6878"}}>ver tudo no Work →</span>
            </div>
            <div style={{display:"flex",flexDirection:"column",gap:8}}>
              {focoTarefas.map(t=>(
                <div key={t.id} style={{display:"flex",alignItems:"center",gap:8}}>
                  <span style={{width:7,height:7,borderRadius:"50%",flexShrink:0,
                    background:COR_URGENCIA_WORK[t.urgencia]}}/>
                  <span style={{flex:1,fontSize:13,color:"#fff",fontWeight:600}}>{t.titulo}</span>
                  <button onClick={()=>concluirTarefa(t)} style={{background:"#274d3a",color:"#7ee0a8",
                    border:"none",borderRadius:5,padding:"3px 10px",fontSize:11,fontWeight:700,
                    cursor:"pointer",flexShrink:0}}>✓</button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 💰 Meta do Mês — lucro, não quantidade de pedidos */}
        <div style={{background:"#1a1416",borderRadius:10,padding:"14px 16px",gridColumn:"1 / -1"}}>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8}}>
            <span style={{fontSize:11,color:"#a8a5b3",textTransform:"uppercase",letterSpacing:"0.4px"}}>
              💰 Meta do Mês (Lucro)
            </span>
            <span style={{fontSize:13,fontWeight:700,color:"#fff"}}>{brl(comercial.lucroMes)} / {brl(metaLucro)}</span>
          </div>
          <div style={{width:"100%",height:6,background:"#2c2838",borderRadius:4,overflow:"hidden",marginBottom:8}}>
            <div style={{width:`${pMeta}%`,height:"100%",background:"#5c1c2d"}}/>
          </div>
          <div style={{display:"flex",justifyContent:"space-between",fontSize:11.5,color:"#a8a5b3"}}>
            <span>{faltaMeta>0?`Falta ${brl(faltaMeta)}`:"Meta batida! 🎉"}</span>
            <span>{comercial.vendasMes} vendas no mês</span>
          </div>
        </div>

        {objetivosDisponiveis.length>0&&(
          <div style={{background:"#1a1416",borderRadius:10,padding:"14px 16px",gridColumn:"1 / -1"}}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8}}>
              <span style={{fontSize:11,color:"#a8a5b3",textTransform:"uppercase",letterSpacing:"0.4px"}}>
                🗺️ Objetivo Ativo
              </span>
              <select value={objetivoAtivo?.id||""} onChange={e=>trocarObjetivo(e.target.value)}
                style={{fontSize:11,fontWeight:600,color:"#c9c6d3",background:"#0d0d0d",
                  border:"1px solid #3a3550",borderRadius:8,padding:"3px 8px",cursor:"pointer",maxWidth:150}}>
                <option value="">Trocar objetivo...</option>
                {objetivosDisponiveis.map(t=><option key={t.id} value={t.id}>{t.titulo}</option>)}
              </select>
            </div>
            {!objetivoAtivo?(
              <div style={{fontSize:13,color:"#6b6878"}}>Escolha um objetivo acima pra acompanhar a etapa atual aqui.</div>
            ):(()=>{
              const proxima=proximaEtapaPendente(objetivoAtivo.etapas);
              const{feitas,total}=progressoEtapas(objetivoAtivo.etapas);
              if(!proxima)return<div style={{fontSize:14,color:"#5cd680",fontWeight:600}}>🎉 Objetivo concluído — {objetivoAtivo.titulo}!</div>;
              return(
                <div>
                  <div style={{fontSize:12,color:"#a8a5b3",marginBottom:4}}>{objetivoAtivo.titulo} · {feitas}/{total} etapas</div>
                  <div style={{display:"flex",alignItems:"center",gap:8}}>
                    <span style={{flex:1,fontSize:14,color:"#fff",fontWeight:600}}>{proxima.titulo}</span>
                    <button onClick={concluirEtapaAtiva} style={{background:"#274d3a",color:"#7ee0a8",
                      border:"none",borderRadius:5,padding:"4px 11px",fontSize:11,fontWeight:700,
                      cursor:"pointer",flexShrink:0}}>✓ Concluir</button>
                  </div>
                  {proxima.porque&&<div style={{fontSize:11.5,color:"#a8a5b3",marginTop:3}}>{proxima.porque}</div>}
                </div>
              );
            })()}
          </div>
        )}

        {/* ⚙️ Pendências operacionais — importante, mas abaixo do comercial */}
        <div style={{background:"#1a1416",borderRadius:10,padding:"14px 16px",gridColumn:"1 / -1"}}>
          <div style={{fontSize:11,color:"#a8a5b3",marginBottom:8,textTransform:"uppercase",letterSpacing:"0.4px"}}>
            ⚙️ Pendências Operacionais
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:4}}>
            {linhaPendencia("Em transporte",emTransp,"#fff",hEmT,setHEmT,
              ()=>onNavigate&&onNavigate("pedidos","Em transporte",null))}
            {linhaPendencia("Atrasados",atrasados,atrasados>0?"#e05c5c":"#5cd680",hAtr,setHAtr,
              ()=>onNavigate&&onNavigate("pedidos","__atrasados__",null))}
            {linhaPendencia("Estoque crítico",estoqueCritico,estoqueCritico>0?"#e05c5c":"#5cd680",hEst,setHEst,
              ()=>onNavigate&&onNavigate("estoque",null,null))}
          </div>
        </div>
      </div>
    </div>
  );
}
const DIAS_SEMANA=["Domingo","Segunda-feira","Terça-feira","Quarta-feira","Quinta-feira","Sexta-feira","Sábado"];
// Card "Calendário Comercial" — hoje sempre em destaque, amanhã ao lado.
// A programação vem de db.calendarioComercial (array de 7 posições, índice = Date.getDay()),
// então dá pra plugar uma tela de edição futuramente sem tocar neste componente.
function CalendarioComercial({db}){
  const hojeIdx=new Date().getDay();
  const amanhaIdx=(hojeIdx+1)%7;
  const cal=db.calendarioComercial;
  return(
    <div style={{background:"#0d0d0d",borderRadius:14,padding:"20px 24px"}}>
      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:14}}>
        <span style={{fontSize:15}}>📅</span>
        <span style={{fontSize:14,fontWeight:700,color:"#d4af37"}}>Calendário Comercial</span>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:12}}>
        <div style={{background:"#241a20",border:"1px solid #5c1c2d",borderRadius:10,
          padding:"14px 16px",position:"relative"}}>
          <span style={{position:"absolute",top:10,right:12,fontSize:9,background:"#5c1c2d",
            color:"#f2c9d4",padding:"2px 8px",borderRadius:10,fontWeight:700,letterSpacing:"0.3px"}}>HOJE</span>
          <div style={{fontSize:11,color:"#c9868b",marginBottom:6}}>{DIAS_SEMANA[hojeIdx]}</div>
          <div style={{fontSize:15,fontWeight:600,color:"#fff"}}>{cal[hojeIdx]}</div>
        </div>
        <div style={{background:"#1a1416",borderRadius:10,padding:"14px 16px"}}>
          <div style={{fontSize:11,color:"#a8a5b3",marginBottom:6}}>Amanhã · {DIAS_SEMANA[amanhaIdx]}</div>
          <div style={{fontSize:15,fontWeight:500,color:"#c9c6d3"}}>{cal[amanhaIdx]}</div>
        </div>
      </div>
    </div>
  );
}
const ORIGENS_VENDA=["Grupo","Futebol","Indicação","Outro"];
const CHECKIN_VAZIO={postagens:"",views:"",lead:"",clienteFidelizado:"",vendas:"",origemVenda:"Grupo",
  pedidosTransporte:"",entradas:"",saidas:"",novosMembros:"",observacao:""};

function CampoNum({label,value,onChange,auto}){
  return(
    <div style={{background:"#1a1416",borderRadius:8,padding:"9px 12px"}}>
      <div style={{fontSize:11,color:"#a8a5b3",marginBottom:4}}>{label}</div>
      <input type="number" min="0" value={value} placeholder="0"
        onChange={e=>onChange(e.target.value)}
        onFocus={e=>e.target.select()}
        style={{width:"100%",background:"transparent",border:"none",outline:"none",
          color:auto?"#7ee0a8":"#fff",fontSize:16,fontWeight:600,fontFamily:"inherit"}}/>
    </div>
  );
}

// Check-in Diário: registra em menos de 1 minuto os números do dia. Pedidos em
// transporte e o financeiro (entradas/saídas) vêm pré-preenchidos com o que já
// está registrado no sistema hoje — o usuário só confirma ou ajusta.
function CheckinDiario({db,setDb}){
  const hj=hoje();
  const jaFeito=!!db.checkins[hj];

  const calcularAuto=()=>{
    const pedidosHoje=db.pedidos.filter(p=>!isEstoque(p)&&p.data===hj);
    const vendas=pedidosHoje.length;
    const pedidosTransporte=db.pedidos.filter(p=>p.status==="Em transporte").length;
    const entAuto=r(pedidosHoje.filter(p=>(p.valorRecebido||0)>0).reduce((a,p)=>a+(p.valorRecebido||0),0));
    const entManual=r(db.caixa.filter(c=>c.tipo==="Entrada"&&c.data===hj).reduce((a,c)=>a+(c.valor||0),0));
    const saidas=r(db.caixa.filter(c=>c.tipo==="Saída"&&c.data===hj).reduce((a,c)=>a+(c.valor||0),0));
    return{vendas,pedidosTransporte,entradas:r(entAuto+entManual),saidas};
  };

  const [f,setF]=useState(()=>{
    if(jaFeito)return{...CHECKIN_VAZIO,...db.checkins[hj]};
    const auto=calcularAuto();
    return{...CHECKIN_VAZIO,vendas:auto.vendas,pedidosTransporte:auto.pedidosTransporte,
      entradas:auto.entradas,saidas:auto.saidas};
  });
  const [editando,setEditando]=useState(!jaFeito);

  const n=(campo,v)=>setF(prev=>({...prev,[campo]:v}));
  const saldo=r(Number(f.entradas||0)-Number(f.saidas||0));

  const finalizar=()=>{
    const registro={...f,saldo,criadoEm:new Date().toISOString()};
    setDb(prev=>({...prev,checkins:{...prev.checkins,[hj]:registro}}));
    setEditando(false);
  };
  const reabrirEdicao=()=>setEditando(true);

  if(!editando&&jaFeito){
    const c=db.checkins[hj];
    return(
      <div style={{background:"#0d0d0d",borderRadius:14,padding:"20px 24px"}}>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:4}}>
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            <span style={{fontSize:15}}>🌅</span>
            <span style={{fontSize:14,fontWeight:700,color:"#d4af37"}}>Check-in Diário</span>
          </div>
          <button onClick={reabrirEdicao} style={{background:"transparent",border:"1px solid #4a4558",
            color:"#c9c6d3",borderRadius:6,padding:"4px 12px",fontSize:12,cursor:"pointer"}}>Editar</button>
        </div>
        <div style={{fontSize:11,color:"#5cd680",marginBottom:14,marginLeft:26}}>✓ Concluído hoje</div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:10}}>
          {[["Vendas",c.vendas],["Postagens",c.postagens],["Leads",c.lead],["Fidelizados",c.clienteFidelizado],
            ["Em transporte",c.pedidosTransporte],["Entradas",brl(c.entradas)],["Saídas",brl(c.saidas)],
            ["Saldo diário",brl(c.saldo)]].map(([lbl,val])=>(
            <div key={lbl} style={{background:"#1a1416",borderRadius:8,padding:"8px 10px"}}>
              <div style={{fontSize:10,color:"#a8a5b3",marginBottom:2}}>{lbl}</div>
              <div style={{fontSize:14,fontWeight:700,color:"#fff"}}>{val||0}</div>
            </div>
          ))}
        </div>
        {c.observacao&&
          <div style={{marginTop:10,fontSize:12,color:"#c9c6d3",fontStyle:"italic"}}>"{c.observacao}"</div>}
      </div>
    );
  }

  return(
    <div style={{background:"#0d0d0d",borderRadius:14,padding:"20px 24px"}}>
      <div style={{marginBottom:14}}>
        <div style={{display:"flex",alignItems:"center",gap:8}}>
          <span style={{fontSize:15}}>🌅</span>
          <span style={{fontSize:14,fontWeight:700,color:"#d4af37"}}>Check-in Diário</span>
        </div>
        <div style={{fontSize:11,color:"#a8a5b3",marginTop:2,marginLeft:26}}>Leva menos de 1 minuto</div>
      </div>

      <div style={{display:"flex",flexDirection:"column",gap:14}}>

        <div>
          <div style={{fontSize:10,color:"#d4af37",textTransform:"uppercase",letterSpacing:"0.6px",
            marginBottom:8,fontWeight:700}}>Comercial</div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:8}}>
            <CampoNum label="Postagens" value={f.postagens} onChange={v=>n("postagens",v)}/>
            <CampoNum label="Views" value={f.views} onChange={v=>n("views",v)}/>
            <CampoNum label="Vendas" value={f.vendas} onChange={v=>n("vendas",v)} auto/>
            <CampoNum label="Lead" value={f.lead} onChange={v=>n("lead",v)}/>
            <div style={{gridColumn:"span 2"}}>
              <CampoNum label="Cliente fidelizado" value={f.clienteFidelizado} onChange={v=>n("clienteFidelizado",v)}/>
            </div>
          </div>
          <div style={{marginTop:8}}>
            <div style={{fontSize:11,color:"#a8a5b3",marginBottom:6}}>Origem da venda</div>
            <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
              {ORIGENS_VENDA.map(o=>(
                <span key={o} onClick={()=>n("origemVenda",o)} style={{
                  background:f.origemVenda===o?"#5c1c2d":"#1c1926",
                  color:f.origemVenda===o?"#fff":"#c9c6d3",fontSize:12,padding:"6px 14px",
                  borderRadius:20,fontWeight:f.origemVenda===o?700:400,cursor:"pointer"}}>{o}</span>
              ))}
            </div>
          </div>
        </div>

        <div>
          <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:8}}>
            <span style={{fontSize:10,color:"#d4af37",textTransform:"uppercase",letterSpacing:"0.6px",
              fontWeight:700}}>Operação</span>
            <span style={{fontSize:9,background:"#1a2b20",color:"#7ee0a8",padding:"2px 7px",
              borderRadius:8,fontWeight:700}}>✓ preenchido automático</span>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:8}}>
            <CampoNum label="Pedidos em transporte" value={f.pedidosTransporte} onChange={v=>n("pedidosTransporte",v)} auto/>
            <CampoNum label="Entradas do dia (R$)" value={f.entradas} onChange={v=>n("entradas",v)} auto/>
            <CampoNum label="Saídas do dia (R$)" value={f.saidas} onChange={v=>n("saidas",v)} auto/>
          </div>
          <div style={{background:"#241a20",border:"1px solid #5c1c2d",borderRadius:8,padding:"9px 12px",
            marginTop:8,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <span style={{fontSize:12,color:"#c9868b"}}>Saldo diário</span>
            <span style={{fontSize:16,fontWeight:700,color:"#fff"}}>{brl(saldo)}</span>
          </div>
        </div>

        <div>
          <div style={{fontSize:10,color:"#d4af37",textTransform:"uppercase",letterSpacing:"0.6px",
            marginBottom:8,fontWeight:700}}>Marketing</div>
          <div style={{maxWidth:250}}>
            <CampoNum label="Novos membros no grupo" value={f.novosMembros} onChange={v=>n("novosMembros",v)}/>
          </div>
        </div>

        <div>
          <div style={{fontSize:10,color:"#d4af37",textTransform:"uppercase",letterSpacing:"0.6px",
            marginBottom:8,fontWeight:700}}>Observação</div>
          <div style={{background:"#1a1416",borderRadius:8,padding:"9px 12px"}}>
            <input value={f.observacao} placeholder="Ex: Cliente perguntou sobre pronta entrega"
              onChange={e=>n("observacao",e.target.value)}
              style={{width:"100%",background:"transparent",border:"none",outline:"none",
                color:"#fff",fontSize:13,fontFamily:"inherit"}}/>
          </div>
        </div>

        <button onClick={finalizar} style={{background:"#5c1c2d",color:"#fff",border:"none",
          borderRadius:8,padding:11,fontSize:13,fontWeight:700,cursor:"pointer",display:"flex",
          alignItems:"center",justifyContent:"center",gap:6,marginTop:4}}>
          <Ico path={<path d="M20 6L9 17l-5-5"/>} size={15} color="#fff"/> Finalizar Check-in
        </button>
      </div>
    </div>
  );
}
// ── CENTRAL WORK — ambiente de trabalho diário, separado do Dashboard ──
function PageCentralWork({db,setDb,onNavigate}){
  const{emTransp,atrasados,estoqueCritico,vendasSemana,metaSemana}=calcularIndicadoresOperacionais(db);
  return(
    <div style={{display:"flex",flexDirection:"column",gap:10}}>
      <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:2}}>
        <div style={{background:"#0d0d0d",borderRadius:8,padding:"5px 10px",display:"flex",
          alignItems:"center",flexShrink:0}}>
          <img src={logoT11} alt="T11 Sports" style={{background:"#fff",borderRadius:8,padding:4,height:20,width:"auto",objectFit:"contain",display:"block"}}/>
        </div>
        <div style={{fontSize:13,color:"#9ca3af"}}>Seu ambiente de trabalho do dia a dia</div>
      </div>
      <CentralComando db={db} setDb={setDb} onNavigate={onNavigate} emTransp={emTransp} atrasados={atrasados}
        estoqueCritico={estoqueCritico} vendasSemana={vendasSemana} metaSemana={metaSemana}/>
      <CalendarioComercial db={db}/>
      <CheckinDiario db={db} setDb={setDb}/>
    </div>
  );
}
function PageDashboard({db,setDb,onNavigate}){
  const [mesSel,setMesSel]=useState(mesAtual());
  const meses=useMemo(()=>{const s=new Set(db.pedidos.map(p=>p.data?.slice(0,7)).filter(Boolean));s.add(mesAtual());return[...s].sort().reverse();},[db.pedidos]);
  const pm=db.pedidos.filter(p=>p.data?.startsWith(mesSel)&&!isEstoque(p));
  const fat=pm.reduce((a,p)=>a+(p.precoVenda||0)*(p.qtd||1),0);
  const cus=pm.reduce((a,p)=>a+((p.custoProduto||0)+(p.custoTaxa||0))*(p.qtd||1),0);
  const luc=r(fat-cus);const marg=fat>0?r((luc/fat)*100):0;
  const receb=pm.reduce((a,p)=>a+(p.valorRecebido||0),0);const pend=r(fat-receb);
  // Atual: só considera o que já entrou de fato no caixa (não o faturamento total projetado)
  const lucAtual=totaisDoMes(db,mesSel).lucroRecebido;
  const margAtual=receb>0?r((lucAtual/receb)*100):null;
  const produzir=db.pedidos.filter(p=>["Reservado","Confirmado"].includes(p.status)&&!isEstoque(p)).length;
  const entregue=db.pedidos.filter(p=>p.status==="Entregue"&&p.data?.startsWith(mesSel)).length;
  const tarefasHj=db.tarefas.filter(t=>t.status!=="Concluído"&&t.status!=="Cancelado"&&t.prazo===hoje()).length;
  const vendas={};db.pedidos.forEach(p=>{const k=`${p.time||p.camisa} ${p.tamanho}`;vendas[k]=(vendas[k]||0)+(p.qtd||1);});
  const topVendas=Object.entries(vendas).sort((a,b)=>b[1]-a[1]).slice(0,5);
  const now=new Date();
  const hora=now.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
  const dataStr=now.toLocaleDateString("pt-BR",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
  const nomeMesSel=(()=>{
    const [ano,mes]=mesSel.split("-");
    const nome=new Date(Number(ano),Number(mes)-1,1).toLocaleDateString("pt-BR",{month:"long",year:"numeric"});
    return nome.charAt(0).toUpperCase()+nome.slice(1);
  })();
  const{emTransp,atrasados}=calcularIndicadoresOperacionais(db);
  // TOTAL A RECEBER (toda a operação) — mesma lógica já usada no "A Receber" do
  // mês (faturamento - recebido), só que sem filtrar por mesSel. Não mexe em
  // nenhum cálculo existente, só reaplica a mesma fórmula num escopo maior.
  const pedidosTodos=db.pedidos.filter(p=>!isEstoque(p));
  const fatTodos=pedidosTodos.reduce((a,p)=>a+(p.precoVenda||0)*(p.qtd||1),0);
  const recebTodos=pedidosTodos.reduce((a,p)=>a+(p.valorRecebido||0),0);
  const aReceberTotal=r(fatTodos-recebTodos);
  const aReceberAnteriores=r(aReceberTotal-pend);
  const metasAtivas=[
    {label:"Pedidos",atual:pm.length,meta:metaPedidos(db.meta,mesSel),fmtFn:v=>String(v),color:"#2563eb"},
    {label:"Faturamento",atual:fat,meta:db.meta.receita,fmtFn:brl,color:"#16a34a"},
    {label:"Posts",atual:0,meta:db.meta.posts||0,fmtFn:v=>String(v),color:"#7c3aed"},
    {label:"Futebol",atual:0,meta:db.meta.futebol||0,fmtFn:v=>String(v),color:"#f97316"},
  ].filter(m=>m.meta>0);

  return(
    <div style={{display:"flex",flexDirection:"column",gap:16}}>
      {/* Hero */}
      <div style={{background:"linear-gradient(135deg,#0d0d0d 0%,#0d0d0d 100%)",borderRadius:14,
        padding:"24px 32px",display:"flex",justifyContent:"center",alignItems:"center",
        minHeight:96,boxShadow:"0 4px 24px rgba(0,0,0,0.2)"}}>
        <img src={logoT11} alt="T11 Sports" style={{background:"#fff",borderRadius:8,padding:4,height:56,width:"auto",objectFit:"contain"}}/>
      </div>

      {/* 4 KPIs operacionais — clicáveis, levam direto para Pedidos já filtrado */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:14}}>
        {[
          {label:"Pedidos a Fazer",icon:"📦",value:produzir,color:"#a16207",status:"todos"},
          {label:"Em transporte",  icon:"🚚", value:emTransp, color:"#2563eb",status:"Em transporte"},
          {label:"Entregue",       icon:"✅", value:entregue, color:"#16a34a",status:"Entregue",sub:nomeMesSel},
          {label:"Atrasados",      icon:"🔴", value:atrasados,color:"#dc2626",status:"__atrasados__"},
        ].map(({label,icon,value,color,status,sub})=>{
          
          return(
            <div key={label}
              onClick={()=>onNavigate&&onNavigate("pedidos",status,status==="Entregue"?mesSel:null)}
              style={{background:"#fff",border:"1px solid #e5e7eb",
                borderRadius:10,padding:"14px 16px",transition:"all 0.18s",cursor:"pointer",
                
                boxShadow:"0 1px 3px rgba(0,0,0,0.04)"}}>
              <div style={{fontSize:22,fontWeight:800,color,lineHeight:1,marginBottom:6}}>{value}</div>
              <div style={{display:"flex",alignItems:"center",gap:6}}>
                <span style={{fontSize:13,lineHeight:1}}>{icon}</span>
                <span style={{fontSize:11,fontWeight:700,color:"#6b7280",textTransform:"uppercase",
                  letterSpacing:"0.4px"}}>{label}</span>
              </div>
              {sub&&<div style={{fontSize:10,color:"#b0aeb6",marginTop:3}}>{sub}</div>}
            </div>
          );
        })}
      </div>

      {/* Visão geral — CRM e Academia, clicáveis, levam pra tela completa */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:14}}>
        {(()=>{
          const clientesTotal=db.clientes.length;
          const clientesAtivos90=db.clientes.filter(c=>situacaoRecenciaCliente(c,db.pedidos)==="Ativo").length;
          const clientesRecorrentes=db.clientes.filter(c=>pedidosDoCliente(c,db.pedidos).length>=2).length;
          const clientesDevendo=db.clientes.filter(c=>deveCliente(c,db.pedidos)>0).length;
          return(
            <div onClick={()=>onNavigate&&onNavigate("crm")} style={{background:"#fff",border:"1px solid #e5e7eb",
              borderRadius:10,padding:"16px 18px",cursor:"pointer",transition:"all 0.15s"}}>
              <div style={{fontSize:12,fontWeight:800,color:"#6b7280",textTransform:"uppercase",
                letterSpacing:"0.4px",marginBottom:12}}>👥 CRM</div>
              <div style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:8}}>
                {[["Clientes",clientesTotal,"#111"],["Ativos (90d)",clientesAtivos90,"#16a34a"],
                  ["Recorrentes",clientesRecorrentes,"#2563eb"],["Devendo",clientesDevendo,clientesDevendo>0?"#dc2626":"#16a34a"]]
                  .map(([lbl,val,cor])=>(
                  <div key={lbl}>
                    <div style={{fontSize:19,fontWeight:800,color:cor}}>{val}</div>
                    <div style={{fontSize:10.5,color:"#9ca3af",marginTop:2}}>{lbl}</div>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}
        {(()=>{
          const nivel=calcularNivelAcademia(db.academia.xp);
          const modulosConcluidos=db.academia.modulos.filter(m=>m.aulas.length>0&&m.aulas.every(a=>a.concluida)).length;
          return(
            <div onClick={()=>onNavigate&&onNavigate("academia")} style={{background:"#fff",border:"1px solid #e5e7eb",
              borderRadius:10,padding:"16px 18px",cursor:"pointer",transition:"all 0.15s"}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
                <div style={{fontSize:12,fontWeight:800,color:"#6b7280",textTransform:"uppercase",
                  letterSpacing:"0.4px"}}>🎓 Academia</div>
                <div style={{fontSize:11,fontWeight:700,color:"#d4af37"}}>{nivel.titulo}</div>
              </div>
              <div style={{height:6,background:"#f3f4f6",borderRadius:4,overflow:"hidden",marginBottom:10}}>
                <div style={{width:`${nivel.progresso}%`,height:"100%",background:"#d4af37"}}/>
              </div>
              <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:8}}>
                {[["XP",db.academia.xp,"#111"],["Sequência",`${db.academia.diasConsecutivos||0}d`,"#f97316"],
                  ["Módulos",`${modulosConcluidos}/${db.academia.modulos.length}`,"#16a34a"]].map(([lbl,val,cor])=>(
                  <div key={lbl}>
                    <div style={{fontSize:16,fontWeight:800,color:cor}}>{val}</div>
                    <div style={{fontSize:10.5,color:"#9ca3af",marginTop:2}}>{lbl}</div>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Pedidos do mês — aparece ANTES dos KPIs mensais */}
      <Section title={`🕐 Pedidos de ${nomeMesSel}`}>
        {pm.length===0?<Empty msg="Nenhum pedido neste mês." icon="🛒"/>:(
          <div style={{width:"100%"}}>
            <table style={{width:"100%",borderCollapse:"collapse",tableLayout:"fixed"}}>
              <colgroup>
                <col style={{width:"8%"}}/><col style={{width:"13%"}}/><col style={{width:"23%"}}/>
                <col style={{width:"11%"}}/><col style={{width:"11%"}}/><col style={{width:"12%"}}/>
                <col style={{width:"11%"}}/><col style={{width:"11%"}}/>
              </colgroup>
              <thead><tr>{["Data","Cliente","Camisa","Custo","Vendido","A Receber","Lucro"].map(h=>
                <th key={h} style={h==="A Receber"?{...TDSM_TH,color:"#dc2626"}:TDSM_TH}>{h}</th>)}
                <th style={{...TDSM_TH,textAlign:"center"}}>Status</th></tr></thead>
              <tbody>
                {[...pm].reverse().map(p=>{
                  const v=r((p.precoVenda||0)*(p.qtd||1));
                  const custo=r(((p.custoProduto||0)+(p.custoTaxa||0))*(p.qtd||1));
                  const lucro=r(v-custo);
                  const sb=r(v-(p.valorRecebido||0));
                  return(
                    <HRow key={p.id}>
                      <td style={{...TDSM,color:"#9ca3af",whiteSpace:"nowrap"}}>{fmtData(p.data)}</td>
                      <td style={{...TDSM,fontWeight:700,color:"#111",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.cliente}</td>
                      <td style={{...TDSM,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                        {p.time||p.camisa}{p.ano&&` ${p.ano}`} {p.uniforme&&`(${p.uniforme})`} · {p.tamanho}
                      </td>
                      <td style={{...TDSM,color:"#dc2626",whiteSpace:"nowrap"}}>{brl(custo)}</td>
                      <td style={{...TDSM,fontWeight:700,whiteSpace:"nowrap"}}>{brl(v)}</td>
                      <td style={{...TDSM,whiteSpace:"nowrap"}}>
                        {sb>0
                          ?<span style={{fontWeight:800,color:"#dc2626"}}>{brl(sb)}</span>
                          :<span style={{color:"#16a34a",fontWeight:700}}>✓ Pago</span>
                        }
                      </td>
                      <td style={{...TDSM,fontWeight:700,color:lucro>=0?"#16a34a":"#dc2626",whiteSpace:"nowrap"}}>{brl(lucro)}</td>
                      <td style={{...TDSM,textAlign:"center"}}><Badge status={p.status} estoque={isEstoque(p)}/></td>
                    </HRow>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {/* Desempenho mensal */}
      <Section title={`📊 ${nomeMesSel}`} action={
        <select value={mesSel} onChange={e=>setMesSel(e.target.value)}
          style={{...INP,width:150,padding:"6px 10px"}}>
          {meses.map(m=><option key={m} value={m}>{m}</option>)}
        </select>
      }>
        <div style={{display:"grid",gridTemplateColumns:"repeat(5,minmax(0,1fr))",gap:12,marginBottom:12}}>
          <KPI label="Pedidos"          value={pm.length}   dark/>
          <KPI label="Faturamento"      value={brl(fat)}    color="#16a34a"/>
          <KPI label="Custos"           value={brl(cus)}    color="#dc2626"/>
          <KPI label="Lucro dos pedidos" value={brl(luc)}    color={luc>=0?"#16a34a":"#dc2626"}/>
          <KPI label="Margem Projetada" value={pct(marg)}   color={marg>=30?"#16a34a":marg>=15?"#ca8a04":"#dc2626"}/>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(5,minmax(0,1fr))",gap:12}}>
          <KPI label="Recebido"     value={brl(receb)} color="#16a34a"/>
          <KPI label="Lucro já recebido"  value={brl(lucAtual)} color={lucAtual>=0?"#16a34a":"#dc2626"}/>
          <KPI label="Margem Atual" value={margAtual===null?"—":pct(margAtual)}
            color={margAtual===null?"#9ca3af":margAtual>=30?"#16a34a":margAtual>=15?"#ca8a04":"#dc2626"}/>
          <KPI label="A Receber"    value={brl(pend)}  color={pend>0?"#ca8a04":"#16a34a"}/>
          <KPI label="Ticket Médio" value={brl(pm.length>0?r(fat/pm.length):0)}/>
        </div>
      </Section>

      {/* 💰 TOTAL A RECEBER — card novo, sozinho, cobre toda a operação (não só o mês) */}
      <div style={{background:"#fff",border:"1px solid #e5e7eb",borderRadius:12,padding:"20px 24px"}}>
        <div style={{fontSize:12,fontWeight:800,color:"#6b7280",textTransform:"uppercase",
          letterSpacing:"0.4px",marginBottom:10}}>💰 Total a Receber</div>
        <div style={{fontSize:34,fontWeight:900,color:aReceberTotal>0?"#ca8a04":"#16a34a",
          lineHeight:1,marginBottom:14}}>{brl(aReceberTotal)}</div>
        <div style={{display:"flex",gap:28,flexWrap:"wrap",alignItems:"center"}}>
          <div>
            <div style={{fontSize:11,color:"#9ca3af"}}>Atual</div>
            <div style={{fontSize:16,fontWeight:700,color:"#111"}}>{brl(pend)}</div>
          </div>
          <div>
            <div style={{fontSize:11,color:"#9ca3af"}}>Anteriores</div>
            <div style={{fontSize:16,fontWeight:700,color:"#111"}}>{brl(aReceberAnteriores)}</div>
          </div>
          <div style={{fontSize:11,color:"#b0aeb6",marginLeft:"auto"}}>Toda a operação</div>
        </div>
      </div>

      {/* Metas */}
      <Section title="🎯 Metas">
        {metasAtivas.length===0?(
          <div style={{textAlign:"center",padding:"20px",color:"#9ca3af",fontSize:13}}>
            Nenhuma meta definida. Configure as metas na página de Pedidos.
          </div>
        ):(
          <div style={{display:"grid",gridTemplateColumns:`repeat(${Math.min(metasAtivas.length,3)},minmax(0,1fr))`,gap:14}}>
            {metasAtivas.map(({label,atual,meta,fmtFn,color})=>{
              const p=meta>0?Math.min(100,(atual/meta)*100):0;
              
              return(
                <div key={label}
                  style={{background:"#f9fafb",borderRadius:10,padding:"16px 18px",
                    border:"1px solid #e5e7eb",transition:"all 0.15s",
                    
                    boxShadow:"none"}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
                    <span style={{fontWeight:700,fontSize:14,color:"#111"}}>{label}</span>
                    <span style={{fontWeight:900,fontSize:15,color}}>
                      {fmtFn(atual)} <span style={{fontWeight:400,color:"#9ca3af",fontSize:12}}>/ {fmtFn(meta)}</span>
                    </span>
                  </div>
                  <Prog value={Math.max(0,atual)} max={meta} color={color}/>
                  <div style={{display:"flex",justifyContent:"space-between",fontSize:11,color:"#9ca3af",marginTop:4}}>
                    <span>{p.toFixed(0)}% concluído</span>
                    {p>=100&&<span style={{color:"#16a34a",fontWeight:700}}>✅ Atingida!</span>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Section>


    </div>
  );
}

// ── ESTOQUE ──────────────────────────────────────────────────
function PageEstoque({db,onAdd,onEdit,onDelete}){
  const [busca,setBusca]=useState("");const [ft,setFt]=useState("Todos");
  const total=db.produtos.reduce((a,p)=>a+p.qtd,0);
  const valor=estoque(db.produtos).valor;
  // Chave normalizada — só para AGRUPAR/COMPARAR. O que aparece na tela continua
  // exatamente como foi digitado no cadastro. Ignora: espaço extra, maiúscula/minúscula,
  // ano embutido no nome (item antigo) e as palavras "Feminina"/"Retrô" fora de parênteses
  // — assim "Vitória", "Vitória 2025 Feminina" e "Vitória Retrô" caem no mesmo grupo.
  // Conteúdo ENTRE parênteses (ex: "(Barbearia)", "(Pai)", "(Juan)") nunca é tocado —
  // esses continuam formando grupos separados de propósito.
  const norm=(s)=>{
    const original=(s||"").trim();
    const parenMatch=original.match(/\([^)]*\)/);
    const parenPart=parenMatch?parenMatch[0].toLowerCase().replace(/\s+/g," "):"";
    const semParen=original.replace(/\([^)]*\)/g,"").trim();
    const limpo=semParen
      .replace(/\b(19|20)\d{2}\b/g,"")
      .replace(/(?<=^|\s)feminin[oa]s?(?=\s|$)/gi,"")
      .replace(/(?<=^|\s)retr[oô]s?(?=\s|$)/gi,"")
      .replace(/\s+/g," ")
      .trim()
      .toLowerCase();
    return (limpo+(parenPart?" "+parenPart:"")).trim();
  };
  // Posição dentro do grupo: Uniforme 1 primeiro, Uniforme 2 depois, Retrô em seguida,
  // "Feminina" sempre por último. Usa os campos estruturados quando existirem; para itens
  // antigos (cadastrados antes desses campos existirem), cai de volta para procurar a
  // palavra no nome, como fallback.
  const tipoRank=(p)=>{
    const texto=`${p.time||""} ${p.nome||""} ${p.uniforme||""}`.toLowerCase();
    const fem=p.feminina===true||(p.feminina===undefined&&texto.includes("feminin"));
    const retro=p.retro===true||(p.retro===undefined&&texto.includes("retr"));
    if(fem)return 3;
    if(retro)return 2;
    if((p.uniforme||"").toLowerCase().includes("2"))return 1;
    return 0;
  };
  const nomesOriginais=new Map(); // normalizado -> nome original mais "genérico" pra representar o grupo
  db.produtos.forEach(p=>{
    const nomeOriginal=(p.time||p.nome||"").trim();
    if(!nomeOriginal)return;
    const key=norm(nomeOriginal);
    const generico=!/\(|feminin|retr[oô]/i.test(nomeOriginal);
    if(!nomesOriginais.has(key)||generico)nomesOriginais.set(key,nomeOriginal);
  });
  const times=["Todos",...nomesOriginais.values()]
    .sort((a,b)=>a==="Todos"?-1:b==="Todos"?1:a.localeCompare(b,"pt-BR"));
  const filtrados=db.produtos.filter(p=>
    (!busca||(p.time||p.nome||"").toLowerCase().includes(busca.toLowerCase())
      ||p.tamanho?.toLowerCase().includes(busca.toLowerCase())
      ||(p.cor||"").toLowerCase().includes(busca.toLowerCase()))
    &&(ft==="Todos"||norm(p.time||p.nome)===norm(ft)))
    .sort((a,b)=>{
      const na=norm(a.time||a.nome);
      const nb=norm(b.time||b.nome);
      if(na<nb)return -1;if(na>nb)return 1;
      // Mesmo grupo: ano mais recente primeiro
      const anoA=Number(a.ano)||0,anoB=Number(b.ano)||0;
      if(anoA!==anoB)return anoB-anoA;
      // Depois: Uniforme 1 → Uniforme 2 → Feminina
      const ra=tipoRank(a),rb=tipoRank(b);
      if(ra!==rb)return ra-rb;
      const ORDER=["PP","P","M","G","GG","XGG","3G","4G"];
      return ORDER.indexOf(a.tamanho)-ORDER.indexOf(b.tamanho);
    });

  const IC = {width:32,height:32,borderRadius:7,border:"1px solid #e5e7eb",background:"#f9fafb",
    cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",color:"#374151"};
  const IC_DEL = {...IC,border:"1px solid #fecaca",background:"#fef2f2",color:"#dc2626"};

  return(
    <div>
      {/* KPIs — apenas o essencial */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:14,marginBottom:20}}>
        <KPI label="📦 Total em Estoque" value={`${total} peça${total!==1?"s":""}`}/>
        <KPI label="💰 Valor em Estoque" value={brl(valor)}/>
      </div>

      <Section>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",
          marginBottom:14,flexWrap:"wrap",gap:10}}>
          <div style={{fontWeight:800,fontSize:15,color:"#111"}}>
            {filtrados.length} camisa{filtrados.length!==1?"s":""}
          </div>
          <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
            <Tabs options={times.map(t=>({k:t,l:t}))} value={ft} onChange={setFt}/>
            <Inp value={busca} onChange={e=>setBusca(e.target.value)}
              placeholder="Buscar..." style={{...INP,width:160}}/>
            <Btn onClick={onAdd}>+ Camisa</Btn>
          </div>
        </div>

        {filtrados.length===0?<Empty msg="Nenhuma camisa encontrada." icon="👕"/>:(
          <div style={{overflowX:"auto"}}>
            <table style={{width:"100%",borderCollapse:"collapse"}}>
              <thead>
                <tr>{["Time / Camisa","Uniforme","Ano","Tam.","Cor","Custo","Qtd",""].map(h=>
                  <th key={h} style={TH}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {(()=>{
                  const rows=[];
                  let lastKey=null;
                  filtrados.forEach(p=>{
                    const teamName=(p.time||p.nome||"Sem time").trim();
                    const key=norm(teamName);
                    if(key!==lastKey){
                      lastKey=key;
                      const count=filtrados.filter(x=>norm(x.time||x.nome||"Sem time")===key).length;
                      rows.push(
                        <tr key={`grupo-${key}`}>
                          <td colSpan={8} style={{padding:"9px 14px 7px",background:"#faf7f8",
                            borderTop:"1px solid #f0e6e9",borderBottom:"1px solid #f0e6e9"}}>
                            <span style={{fontWeight:800,fontSize:12,color:"#5c1c2d",
                              textTransform:"uppercase",letterSpacing:"0.4px"}}>{teamName}</span>
                            <span style={{marginLeft:8,fontSize:11,color:"#9ca3af",fontWeight:600}}>
                              {count} {count===1?"item":"itens"}
                            </span>
                          </td>
                        </tr>
                      );
                    }
                    const ct=r((p.custoProduto||0)+(p.custoTaxa||0));
                    const zero=p.qtd===0;
                    rows.push(
                      <HRow key={p.id}>
                        <td style={TD}>
                          <div style={{fontWeight:700,color:"#111",fontSize:13}}>
                            {p.time||p.nome}{p.ano&&<span style={{color:"#9ca3af",fontWeight:400}}> {p.ano}</span>}
                            {p.retro&&<span style={{marginLeft:6,fontSize:10,fontWeight:700,color:"#92400e",
                              background:"#fffbeb",padding:"2px 7px",borderRadius:20}}>Retrô</span>}
                            {p.feminina&&<span style={{marginLeft:6,fontSize:10,fontWeight:700,color:"#be185d",
                              background:"#fdf2f7",padding:"2px 7px",borderRadius:20}}>Feminina</span>}
                          </div>
                        </td>
                        <td style={{...TD,color:"#6b7280",fontSize:12}}>{p.uniforme||"—"}</td>
                        <td style={{...TD,color:"#6b7280",fontSize:12}}>{p.ano||"—"}</td>
                        <td style={{...TD,fontWeight:600}}>{p.tamanho}</td>
                        <td style={{...TD,color:"#6b7280",fontSize:12}}>{p.cor||"—"}</td>
                        <td style={TD}>{brl(ct)}</td>
                        <td style={TD}>
                          <span style={{fontWeight:800,fontSize:15,
                            color:zero?"#dc2626":"#16a34a"}}>
                            {p.qtd}
                          </span>
                        </td>
                        <td style={TD}>
                          <div style={{display:"flex",gap:5}}>
                            <button onClick={()=>onEdit(p)} title="Editar" style={IC}>
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4z"/></svg>
                            </button>
                            <button onClick={()=>onDelete(p.id)} title="Excluir" style={IC_DEL}>
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
                            </button>
                          </div>
                        </td>
                      </HRow>
                    );
                  });
                  return rows;
                })()}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}

// Seção colapsável de pedidos para estoque (Opção B)
function EstoqueColapsavel({pedidos,onEdit,onDelete}){
  const [aberto,setAberto]=useState(false);
  const [h,setH]=useState(false);
  return(
    <div style={{background:"#fff",border:"1px solid #e5e7eb",borderRadius:12,marginBottom:16,overflow:"hidden"}}>
      <div onClick={()=>setAberto(a=>!a)} onMouseEnter={()=>setH(true)} onMouseLeave={()=>setH(false)}
        style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"14px 20px",
          cursor:"pointer",background:h?"#f9fafb":"#fff",transition:"background 0.15s",
          borderBottom:aberto?"1px solid #e5e7eb":"none"}}>
        <div style={{display:"flex",alignItems:"center",gap:10}}>
          <span style={{fontSize:16}}>📦</span>
          <span style={{fontWeight:700,fontSize:14,color:"#374151"}}>Pedidos para Estoque</span>
          <span style={{background:"#ecfdf5",color:"#065f46",border:"1px solid #6ee7b7",
            padding:"2px 10px",borderRadius:20,fontSize:12,fontWeight:700}}>{pedidos.length}</span>
        </div>
        <span style={{fontSize:18,color:"#9ca3af",transition:"transform 0.2s",
          transform:aberto?"rotate(180deg)":"none"}}>⌄</span>
      </div>
      {aberto&&(
        <div style={{overflowX:"auto",padding:"0 0 4px"}}>
          <table style={{width:"100%",borderCollapse:"collapse"}}>
            <thead><tr>{["Data","ID","Camisa","Tamanho","Custo","Status",""].map(h=><th key={h} style={TH}>{h}</th>)}</tr></thead>
            <tbody>
              {pedidos.map(p=>{
                const c=r(((p.custoProduto||0)+(p.custoTaxa||0))*(p.qtd||1));
                return(
                  <HRow key={p.id}>
                    <td style={{...TD,color:"#9ca3af"}}>{fmtData(p.data)}</td>
                    <td style={{...TD,color:"#9ca3af",fontSize:12}}>#{p.id}</td>
                    <td style={TD}><div style={{fontWeight:600,color:"#374151"}}>{p.time||p.camisa}{p.ano&&` ${p.ano}`}</div></td>
                    <td style={TD}>{p.tamanho}</td>
                    <td style={TD}>{brl(c)}</td>
                    <td style={TD}><Badge status={p.status}/></td>
                    <td style={TD}><div style={{display:"flex",gap:5}}>
                      <button onClick={()=>onEdit(p)} title="Editar" style={{width:32,height:32,borderRadius:7,border:"1px solid #e5e7eb",background:"#f9fafb",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",color:"#374151"}}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4z"/></svg>
                      </button>
                      <button onClick={()=>onDelete(p.id)} title="Excluir" style={{width:32,height:32,borderRadius:7,border:"1px solid #fecaca",background:"#fef2f2",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",color:"#dc2626"}}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
                      </button>
                    </div></td>
                  </HRow>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── PEDIDOS ──────────────────────────────────────────────────
function PagePedidos({db,onAdd,onEdit,onDelete,onUpdateMeta,statusInicial,mesInicial}){
  const [filtro,setFiltro]=useState("mes");const [busca,setBusca]=useState("");
  const [statusFiltro,setStatusFiltro]=useState(statusInicial||"todos");
  const [mesFiltro,setMesFiltro]=useState(""); // "" = usa o filtro de período acima
  const [mm,setMm]=useState(false);const [mt,setMt]=useState({...db.meta});
  const m=mesAtual();const hj=hoje();const sw=semIni();const mp=mesPrev();

  // Gera lista de meses com pedidos (últimos 12 meses + meses que têm pedido)
  const mesesDisponiveis=useMemo(()=>{
    const set=new Set();
    // Últimos 12 meses
    for(let i=0;i<12;i++){
      const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-i);
      set.add(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`);
    }
    // Meses de pedidos existentes
    db.pedidos.forEach(p=>{if(p.data)set.add(p.data.slice(0,7));});
    return [...set].sort().reverse();
  },[db.pedidos]);

  // Quando chega um status específico vindo do Dashboard (e opcionalmente um mês, ex: card Entregue)
  useEffect(()=>{
    if(statusInicial){
      setStatusFiltro(statusInicial==="__atrasados__"?"__atrasados__":statusInicial);
      if(mesInicial){setMesFiltro(mesInicial);}
      else{setFiltro("todos");setMesFiltro("");}
    }
  },[statusInicial,mesInicial]);

  const filtrados=db.pedidos.filter(p=>{
    let mf;
    if(mesFiltro){mf=p.data?.startsWith(mesFiltro);}
    else{mf=filtro==="todos"?true:filtro==="hoje"?p.data===hj:filtro==="semana"?p.data>=sw:filtro==="mes_ant"?p.data?.startsWith(mp):p.data?.startsWith(m);}
    const sf=statusFiltro==="todos"?true:statusFiltro==="__atrasados__"?isAtrasado(p):statusFiltro==="__estoque__"?isEstoque(p):p.status===statusFiltro;
    return mf&&sf&&(!busca||p.cliente?.toLowerCase().includes(busca.toLowerCase())||p.time?.toLowerCase().includes(busca.toLowerCase())||p.camisa?.toLowerCase().includes(busca.toLowerCase()));
  });

  // Separar vendas de estoque
  const filtradosVendas=filtrados.filter(p=>!isEstoque(p));
  const filtradosEstoque=filtrados.filter(p=>isEstoque(p));

  // Ordenar por prioridade:
  // 1. A Fazer (produzir) | 2. Atrasado | 3. Em Transporte | 4. Pedido Feito
  // 5. Entregue com saldo pendente (cobrar) | 6. Concluído (entregue + pago)
  const prioridade=(p)=>{
    if(p.status==="Chegou"||isAtrasado(p))return 1;
    if(p.status==="Reservado"||p.status==="Confirmado")return 2;
    if(p.status==="Em transporte")return 3;
    if(p.status==="Comprado")return 4;
    const sb=r((p.precoVenda||0)-(p.valorRecebido||0));
    if(p.status==="Entregue"&&sb>0)return 5;
    return 6; // concluído
  };
  const vendaOrdenada=[...filtradosVendas].sort((a,b)=>prioridade(a)-prioridade(b));

  const mesKPI=mesFiltro||m;
  const pm=db.pedidos.filter(p=>p.data?.startsWith(mesKPI)&&!isEstoque(p));
  const fat=pm.reduce((a,p)=>a+(p.precoVenda||0)*(p.qtd||1),0);
  const cus=pm.reduce((a,p)=>a+((p.custoProduto||0)+(p.custoTaxa||0))*(p.qtd||1),0);
  const luc=r(fat-cus);const rec=pm.reduce((a,p)=>a+(p.valorRecebido||0),0);
  const marg=fat>0?r((luc/fat)*100):0;
  const lucAtual=totaisDoMes(db,mesKPI).lucroRecebido;
  const margAtual=rec>0?r((lucAtual/rec)*100):null;
  const nomeMesKPI=(()=>{const [ano,mesN]=mesKPI.split("-");const n=new Date(Number(ano),Number(mesN)-1,1).toLocaleDateString("pt-BR",{month:"long",year:"numeric"});return n.charAt(0).toUpperCase()+n.slice(1);})();
  const FILTROS=[{k:"hoje",l:"Hoje"},{k:"semana",l:"Esta semana"},{k:"mes",l:"Este mês"},{k:"mes_ant",l:"Mês passado"},{k:"todos",l:"Todos"}];
  const FILTROS_STATUS=[
    {k:"todos",l:"Todos os status"},
    {k:"__atrasados__",l:"⚠ Atrasados (+7 dias)"},
    {k:"__estoque__",l:"📦 Pedidos de Estoque"},
    ...ST_PEDIDO.map(s=>({k:s,l:s}))
  ];
  return(
    <div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:16}}>
        <div style={{fontSize:22,fontWeight:800,color:"#111"}}>Pedidos</div>
        <div style={{display:"flex",gap:8}}><Btn v="sec" onClick={()=>{setMt({...db.meta});setMm(true);}}>🎯 Meta</Btn><Btn onClick={onAdd}>+ Pedido</Btn></div>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(5,minmax(0,1fr))",gap:12,marginBottom:12}}>
        <KPI label={`Pedidos ${nomeMesKPI.split(" ")[0]}`} value={pm.length} dark/>
        <KPI label="Faturamento" value={brl(fat)} color="#16a34a"/>
        <KPI label="Custo" value={brl(cus)} color="#dc2626"/>
        <KPI label="Lucro dos pedidos" value={brl(luc)} color={luc>=0?"#16a34a":"#dc2626"}/>
        <KPI label="Margem Projetada" value={pct(marg)} color={marg>=30?"#16a34a":marg>=15?"#ca8a04":"#dc2626"}/>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(5,minmax(0,1fr))",gap:12,marginBottom:16}}>
        <KPI label="Recebido"     value={brl(rec)} color="#16a34a"/>
        <KPI label="Lucro já recebido"  value={brl(lucAtual)} color={lucAtual>=0?"#16a34a":"#dc2626"}/>
        <KPI label="Margem Atual" value={margAtual===null?"—":pct(margAtual)}
          color={margAtual===null?"#9ca3af":margAtual>=30?"#16a34a":margAtual>=15?"#ca8a04":"#dc2626"}/>
        <KPI label="A Receber"    value={brl(r(fat-rec))} color={fat-rec>0?"#ca8a04":"#16a34a"}/>
        <KPI label="Ticket Médio" value={brl(pm.length>0?r(fat/pm.length):0)}/>
      </div>
      {(()=>{
        const metas=[{l:"Pedidos",a:pm.length,m:metaPedidos(db.meta,mesKPI),f:v=>String(v)},
          {l:"Faturamento",a:fat,m:db.meta.receita,f:brl}].filter(x=>x.m>0);
        if(metas.length===0)return null;
        return(
          <Section title={`🎯 Meta de ${nomeMesKPI}`}>
            <div style={{display:"grid",gridTemplateColumns:`repeat(${metas.length},minmax(0,1fr))`,gap:20}}>
              {metas.map(({l,a,m:mv,f})=>{
                const p=mv>0?Math.min(100,(a/mv)*100):0;
                return(<div key={l}><div style={{display:"flex",justifyContent:"space-between",fontSize:12,color:"#6b7280",marginBottom:2}}><span>{l}: <strong>{f(a)}</strong> / {f(mv)}</span><span style={{fontWeight:700}}>{p.toFixed(0)}%</span></div><Prog value={Math.max(0,a)} max={mv} color="#111"/></div>);
              })}
            </div>
          </Section>
        );
      })()}
      {(statusFiltro!=="todos")&&(
        <Alert type="info">
          {statusFiltro==="__atrasados__"
            ?"⚠ Mostrando pedidos atrasados (A Fazer há mais de 7 dias)"
            :<>Mostrando pedidos com status <strong>{statusFiltro}</strong></>}
          <button onClick={()=>setStatusFiltro("todos")} style={{marginLeft:"auto",border:"none",
            background:"none",cursor:"pointer",fontWeight:700,color:"#2563eb",fontSize:12}}>Limpar filtro</button>
        </Alert>
      )}
      {mesFiltro&&(
        <Alert type="info">
          📅 Filtrando por {(()=>{const[ano,mesN]=mesFiltro.split("-");const n=new Date(Number(ano),Number(mesN)-1,1).toLocaleDateString("pt-BR",{month:"long",year:"numeric"});return n.charAt(0).toUpperCase()+n.slice(1);})()}
          <button onClick={()=>setMesFiltro("")} style={{marginLeft:"auto",border:"none",
            background:"none",cursor:"pointer",fontWeight:700,color:"#2563eb",fontSize:12}}>Limpar</button>
        </Alert>
      )}
      <Section action={
        <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
          {!mesFiltro&&<Tabs options={FILTROS} value={filtro} onChange={setFiltro}/>}
          <select value={mesFiltro} onChange={e=>{setMesFiltro(e.target.value);if(e.target.value)setFiltro("todos");}}
            style={{...INP,width:150,padding:"6px 10px",fontSize:12}}>
            <option value="">Por mês ▾</option>
            {mesesDisponiveis.map(mes=>{
              const [ano,mesN]=mes.split("-");
              const nome=new Date(Number(ano),Number(mesN)-1,1).toLocaleDateString("pt-BR",{month:"long",year:"numeric"});
              return<option key={mes} value={mes}>{nome.charAt(0).toUpperCase()+nome.slice(1)}</option>;
            })}
          </select>
          <select value={statusFiltro} onChange={e=>setStatusFiltro(e.target.value)}
            style={{...INP,width:190,padding:"6px 10px",fontSize:12}}>
            {FILTROS_STATUS.map(s=><option key={s.k} value={s.k}>{s.l}</option>)}
          </select>
          <Inp value={busca} onChange={e=>setBusca(e.target.value)} placeholder="Buscar..." style={{...INP,width:160}}/>
        </div>
      }>
        <div style={{fontWeight:800,fontSize:15,color:"#111",marginBottom:14}}>
          Pedidos {vendaOrdenada.length>0&&<span style={{color:"#9ca3af",fontWeight:400,fontSize:13}}>({vendaOrdenada.length})</span>}
        </div>
        {vendaOrdenada.length===0?<Empty msg="Nenhum pedido encontrado." icon="🛒"/>:(
          <div style={{width:"100%"}}>
            <table style={{width:"100%",borderCollapse:"collapse",tableLayout:"fixed"}}>
              <colgroup>
                <col style={{width:"7%"}}/><col style={{width:"13%"}}/><col style={{width:"18%"}}/>
                <col style={{width:"9%"}}/><col style={{width:"9%"}}/><col style={{width:"9%"}}/>
                <col style={{width:"8%"}}/><col style={{width:"8%"}}/><col style={{width:"11%"}}/>
                <col style={{width:"8%"}}/>
              </colgroup>
              <thead><tr>{["Data","Cliente","Produto","Custo","Vendido","A Receber","Lucro","Margem","Status",""].map(h=>
                <th key={h} style={h==="A Receber"?{...TH,color:"#dc2626"}:TH}>{h}</th>)}</tr></thead>
              <tbody>
                {vendaOrdenada.map(p=>{
                  const v=r((p.precoVenda||0)*(p.qtd||1));const c=r(((p.custoProduto||0)+(p.custoTaxa||0))*(p.qtd||1));
                  const l=r(v-c);const sb=r(v-(p.valorRecebido||0));
                  const recebido=p.valorRecebido||0;
                  // Margem realista: baseada só no que já entrou de fato (não no valor total da venda)
                  const margemRecebida=recebido>0?r(((recebido-c)/recebido)*100):null;
                  const concluido=p.status==="Entregue"&&sb<=0;
                  return(
                    <HRow key={p.id}>
                      <td style={{...TD,color:"#9ca3af",whiteSpace:"nowrap"}}>{fmtData(p.data)}</td>
                      <td style={{...TD,verticalAlign:"top"}}>
                        <div style={{display:"flex",alignItems:"center",gap:6,overflow:"hidden"}}>
                          {concluido&&(
                            <span style={{width:16,height:16,borderRadius:"50%",background:"#16a34a",
                              display:"inline-flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff"
                                strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="20 6 9 17 4 12"/>
                              </svg>
                            </span>
                          )}
                          <div style={{fontWeight:700,color:"#111",fontSize:13,
                            overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.cliente}</div>
                        </div>
                        {p.captacao&&<div style={{fontSize:10.5,color:"#9ca3af",marginTop:2}}>Captação: {p.captacao}</div>}
                      </td>
                      <td style={{...TD,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                        {p.time||p.camisa}{p.ano&&` ${p.ano}`} {p.uniforme&&`(${p.uniforme})`} · {p.tamanho}
                        {(p.qtd||1)>1&&<span style={{color:"#9ca3af"}}> · Qtd {p.qtd}</span>}
                      </td>
                      <td style={{...TD,color:"#dc2626",whiteSpace:"nowrap"}}>{brl(c)}</td>
                      <td style={{...TD,fontWeight:700,whiteSpace:"nowrap"}}>{brl(v)}</td>
                      <td style={{...TD,whiteSpace:"nowrap"}}>
                        {sb>0
                          ?<span style={{fontWeight:800,color:"#dc2626"}}>{brl(sb)}</span>
                          :<span style={{color:"#16a34a",fontWeight:700}}>✓ Pago</span>
                        }
                      </td>
                      <td style={{...TD,fontWeight:700,color:l>=0?"#16a34a":"#dc2626",whiteSpace:"nowrap"}}>{brl(l)}</td>
                      <td style={TD}>{margemRecebida===null?<span style={{color:"#c4c1cc",fontSize:12}}>—</span>:<MargBadge marg={margemRecebida}/>}</td>
                      <td style={TD}><Badge status={isAtrasado(p)?"Atrasado":p.status}/></td>
                      <td style={TD}><div style={{display:"flex",gap:5}}>
                        <button onClick={()=>onEdit(p)} title="Editar" style={{width:30,height:30,borderRadius:7,border:"1px solid #e5e7eb",background:"#f9fafb",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",color:"#374151"}}>
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4z"/></svg>
                        </button>
                        <button onClick={()=>onDelete(p.id)} title="Excluir" style={{width:30,height:30,borderRadius:7,border:"1px solid #fecaca",background:"#fef2f2",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",color:"#dc2626"}}>
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
                        </button>
                      </div></td>
                    </HRow>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {/* Seção colapsável de pedidos para estoque — Opção B */}
      {filtradosEstoque.length>0&&(
        <EstoqueColapsavel pedidos={filtradosEstoque} onEdit={onEdit} onDelete={onDelete}/>
      )}
      {mm&&<Modal title="Editar Meta Mensal" onClose={()=>setMm(false)}>
        <div style={{display:"flex",flexWrap:"wrap",gap:12}}>
          <Field label="Meta de Pedidos"><Inp type="number" min="0" value={mt.pedidos} onChange={e=>setMt(m=>({...m,pedidos:parseInt(e.target.value)||0}))}/></Field>
          <Field label="Meta de Faturamento (R$)"><Inp type="number" min="0" step="0.01" value={mt.receita} onChange={e=>setMt(m=>({...m,receita:parseFloat(e.target.value)||0}))}/></Field>
          <Field label="Meta de Lucro (R$) — usada na Central"><Inp type="number" min="0" step="0.01" value={mt.lucro} onChange={e=>setMt(m=>({...m,lucro:parseFloat(e.target.value)||0}))}/></Field>
        </div>
        <MBtns onClose={()=>setMm(false)} onSave={()=>{onUpdateMeta(mt);setMm(false);}} label="Salvar Meta"/>
      </Modal>}
    </div>
  );
}

// ── GESTÃO KANBAN ─────────────────────────────────────────────
// ── CUSTO/LUCRO ───────────────────────────────────────────────
function PageCusto({db,setDb}){
  const [filtro,setFiltro]=useState("mes");const [modalD,setModalD]=useState(false);
  const [fd,setFd]=useState({data:hoje(),categoria:"Produto / Estoque",descricao:"",valor:0});
  const m=mesAtual();const hj=hoje();const sw=semIni();const mp=mesPrev();
  const FILTROS=[{k:"hoje",l:"Hoje"},{k:"semana",l:"Esta semana"},{k:"mes",l:"Este mês"},{k:"mes_ant",l:"Mês passado"},{k:"todos",l:"Todos"}];
  const fd2=x=>{const d=x.data||"";if(filtro==="hoje")return d===hj;if(filtro==="semana")return d>=sw;if(filtro==="mes_ant")return d.startsWith(mp);if(filtro==="todos")return true;return d.startsWith(m);};

  // Pedidos de venda (sem estoque) no período
  const peds=db.pedidos.filter(p=>fd2(p)&&!isEstoque(p));
  const recTotal=r(peds.reduce((a,p)=>a+(p.precoVenda||0)*(p.qtd||1),0));
  const recebido=r(peds.reduce((a,p)=>a+(p.valorRecebido||0),0));
  const aReceber=r(recTotal-recebido);
  const cusProd=r(peds.reduce((a,p)=>a+(p.custoProduto||0)*(p.qtd||1),0));
  const cusTaxa=r(peds.reduce((a,p)=>a+(p.custoTaxa||0)*(p.qtd||1),0));

  // Despesas manuais (Caixa - tipo Saída) no período
  const saidasPeriodo=db.caixa.filter(c=>c.tipo==="Saída"&&fd2(c));
  const despesas=saidasPeriodo.filter(c=>!c.jaNoPedido);
  const totDesp=r(despesas.reduce((a,c)=>a+(c.valor||0),0));

  const cusTotal=r(cusProd+cusTaxa+totDesp);
  const lucBruto=r(recTotal-cusProd-cusTaxa);
  const lucLiq=r(recTotal-cusTotal);
  const marg=recTotal>0?r((lucLiq/recTotal)*100):0;
  // Atual: baseado só no que já entrou de fato (recebido), não no faturamento projetado
  const lucLiqAtual=r(recebido-cusTotal);
  const margAtual=recebido>0?r((lucLiqAtual/recebido)*100):null;

  const salvD=()=>{
    if(!fd.descricao.trim())return alert("Informe a descrição.");
    if(!fd.valor||fd.valor<=0)return alert("Informe o valor.");
    setDb(prev=>{const id=prev.nextId+1;return{...prev,nextId:id,caixa:[...prev.caixa,{...fd,tipo:"Saída",id}]};});
    setFd({data:hoje(),categoria:"Produto / Estoque",descricao:"",valor:0});
    setModalD(false);
  };
  const delD=id=>{if(!window.confirm("Excluir?"))return;setDb(prev=>({...prev,caixa:prev.caixa.filter(c=>c.id!==id)}));};

  return(
    <div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:16}}>
        <div style={{fontSize:22,fontWeight:800,color:"#111"}}>Custo / Lucro</div>
        <Btn onClick={()=>setModalD(true)}>+ Despesa</Btn>
      </div>
      <div style={{marginBottom:16}}><Tabs options={FILTROS} value={filtro} onChange={setFiltro}/></div>

      {/* KPIs principais — margem real primeiro, é o que já entrou de fato */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(5,minmax(0,1fr))",gap:12,marginBottom:16}}>
        <KPI label="💰 Faturamento" value={brl(recTotal)} color="#111"/>
        <KPI label="✅ Recebido" value={brl(recebido)} color="#16a34a"/>
        <KPI label="⏳ A Receber" value={brl(aReceber)} color={aReceber>0?"#ca8a04":"#16a34a"}/>
        <KPI label="📈 Margem Real" value={margAtual===null?"—":`${margAtual.toFixed(1)}%`}
          color={margAtual===null?"#9ca3af":margAtual>=30?"#16a34a":margAtual>=15?"#ca8a04":"#dc2626"}/>
        <KPI label="📊 Margem Projetada" value={`${marg.toFixed(1)}%`} color={marg>=30?"#16a34a":marg>=15?"#ca8a04":"#dc2626"}/>
      </div>

      {/* Resumo financeiro */}
      <Section title="📋 Resumo do Período">
        {[
          {icon:"💰",label:"Receita Total (vendas)",value:brl(recTotal),color:"#111",bold:false},
          {icon:"📦",label:"Custo dos Produtos",value:`- ${brl(cusProd)}`,color:"#dc2626",bold:false},
          {icon:"📋",label:"Taxas / Importação",value:`- ${brl(cusTaxa)}`,color:"#dc2626",bold:false},
          {icon:"🏆",label:"Lucro Bruto",value:brl(lucBruto),color:lucBruto>=0?"#16a34a":"#dc2626",bold:true},
          {icon:"🧾",label:"Despesas (frete, outros)",value:`- ${brl(totDesp)}`,color:"#dc2626",bold:false},
        ].map(({icon,label,value,color,bold})=>(
          <div key={label} style={{display:"flex",justifyContent:"space-between",alignItems:"center",
            padding:"12px 0",borderBottom:"1px solid #f5f5f5"}}>
            <span style={{fontSize:14,color:"#374151",fontWeight:bold?700:400}}>{icon} {label}</span>
            <span style={{fontSize:bold?17:15,fontWeight:bold?800:600,color}}>{value}</span>
          </div>
        ))}
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",
          padding:"14px 0",borderTop:"2px solid #e5e7eb",marginTop:4}}>
          <span style={{fontSize:15,fontWeight:800,color:"#111"}}>📈 Lucro Líquido Real</span>
          <span style={{fontSize:20,fontWeight:900,color:lucLiqAtual>=0?"#16a34a":"#dc2626"}}>{brl(lucLiqAtual)}</span>
        </div>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 0"}}>
          <span style={{fontSize:13,fontWeight:700,color:"#6b7280"}}>🎯 Lucro Líquido Projetado</span>
          <span style={{fontSize:16,fontWeight:800,color:lucLiq>=0?"#16a34a":"#dc2626"}}>{brl(lucLiq)}</span>
        </div>
      </Section>

      {/* Pedidos no período */}
      <Section title={`🛒 Pedidos (${peds.length})`}>
        {peds.length===0?<Empty msg="Nenhum pedido de venda neste período." icon="🛒"/>:(
          <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse"}}>
            <thead><tr>{["Data","Cliente","Camisa","Vendido","Recebido","Custo","Lucro","Margem","Status"].map(h=><th key={h} style={TH}>{h}</th>)}</tr></thead>
            <tbody>{[...peds].reverse().map(p=>{
              const v=r((p.precoVenda||0)*(p.qtd||1));
              const c=r(((p.custoProduto||0)+(p.custoTaxa||0))*(p.qtd||1));
              const l=r(v-c);const mg2=v>0?r((l/v)*100):0;
              return<HRow key={p.id}>
                <td style={{...TD,color:"#9ca3af"}}>{fmtData(p.data)}</td>
                <td style={{...TD,fontWeight:700}}>{p.cliente}</td>
                <td style={TD}>{p.time||p.camisa}{p.ano?` ${p.ano}`:""} {p.tamanho}</td>
                <td style={{...TD,fontWeight:700}}>{brl(v)}</td>
                <td style={{...TD,color:"#16a34a",fontWeight:700}}>{brl(p.valorRecebido||0)}</td>
                <td style={{...TD,color:"#dc2626"}}>{brl(c)}</td>
                <td style={{...TD,fontWeight:700,color:l>=0?"#16a34a":"#dc2626"}}>{brl(l)}</td>
                <td style={TD}><MargBadge marg={mg2}/></td>
                <td style={TD}><Badge status={p.status}/></td>
              </HRow>;
            })}</tbody>
          </table></div>
        )}
      </Section>

      {/* Despesas manuais */}
      <Section title="🧾 Despesas Manuais">
        {despesas.length===0?<Empty msg="Nenhuma despesa neste período." icon="🧾"/>:(
          <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse"}}>
            <thead><tr>{["Data","Categoria","Descrição","Valor",""].map(h=><th key={h} style={TH}>{h}</th>)}</tr></thead>
            <tbody>{[...despesas].reverse().map(c=>(
              <HRow key={c.id}>
                <td style={{...TD,color:"#9ca3af"}}>{fmtData(c.data)}</td>
                <td style={TD}><span style={{background:"#f3f4f6",color:"#374151",padding:"2px 10px",borderRadius:20,fontSize:11,fontWeight:700}}>{c.categoria}</span></td>
                <td style={{...TD,fontWeight:600,color:"#111"}}>{c.descricao}</td>
                <td style={{...TD,fontWeight:700,color:"#dc2626"}}>- {brl(c.valor)}</td>
                <td style={TD}><button onClick={()=>delD(c.id)} style={{width:32,height:32,borderRadius:7,border:"1px solid #fecaca",background:"#fef2f2",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",color:"#dc2626"}}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg></button></td>
              </HRow>
            ))}</tbody>
          </table></div>
        )}
      </Section>

      {modalD&&<Modal title="Nova Despesa" onClose={()=>setModalD(false)}>
        <div style={{display:"flex",flexWrap:"wrap",gap:12}}>
          <Field label="Data" half><Inp type="date" value={fd.data} onChange={e=>setFd(p=>({...p,data:e.target.value}))}/></Field>
          <Field label="Categoria" half><Sel value={fd.categoria} onChange={e=>setFd(p=>({...p,categoria:e.target.value}))}>{CATS_DESP.map(c=><option key={c}>{c}</option>)}</Sel></Field>
          <Field label="Descrição"><Inp value={fd.descricao} onChange={e=>setFd(p=>({...p,descricao:e.target.value}))} placeholder="ex: Frete 10 camisas Bahia..." autoFocus/></Field>
          <Field label="Valor (R$)"><Inp type="number" min="0" step="0.01" value={fd.valor} onChange={e=>setFd(p=>({...p,valor:parseFloat(e.target.value)||0}))}/></Field>
        </div>
        <MBtns onClose={()=>setModalD(false)} onSave={salvD}/>
      </Modal>}
    </div>
  );
}

// ── CAIXA ────────────────────────────────────────────────────
function PageCaixa({db,setDb}){
  const [filtro,setFiltro]=useState("mes");
  const [modalTipo,setModalTipo]=useState(null); // "Entrada" ou "Saída"
  const [f,setF]=useState({data:hoje(),tipo:"Entrada",descricao:"",valor:0,categoria:"Venda"});
  const m=mesAtual();const hj=hoje();const sw=semIni();const mp=mesPrev();
  const FILTROS=[{k:"hoje",l:"Hoje"},{k:"semana",l:"Esta semana"},{k:"mes",l:"Este mês"},{k:"mes_ant",l:"Mês passado"},{k:"todos",l:"Todos"}];
  const fd2=x=>{const d=x.data||"";if(filtro==="hoje")return d===hj;if(filtro==="semana")return d>=sw;if(filtro==="mes_ant")return d.startsWith(mp);if(filtro==="todos")return true;return d.startsWith(m);};

  // ✅ Entradas automáticas: valor recebido dos pedidos de venda no período
  const pedsRecebidos=db.pedidos.filter(p=>fd2(p)&&!isEstoque(p)&&(p.valorRecebido||0)>0);
  const entAutomatic=r(pedsRecebidos.reduce((a,p)=>a+(p.valorRecebido||0),0));

  // Entradas manuais (ex: venda extra, reembolso)
  const entManual=db.caixa.filter(c=>c.tipo==="Entrada"&&fd2(c));
  const totEntManual=r(entManual.reduce((a,c)=>a+(c.valor||0),0));

  // Saídas (despesas: frete, taxa, etc.)
  const saidas=db.caixa.filter(c=>c.tipo==="Saída"&&fd2(c));
  const totSaidas=r(saidas.reduce((a,c)=>a+(c.valor||0),0));

  const totalEntradas=r(entAutomatic+totEntManual);
  const saldo=r(totalEntradas-totSaidas);

  const abrirModal=(tipo)=>{
    setF({data:hoje(),tipo,descricao:"",valor:0,
      categoria:tipo==="Entrada"?"Venda extra":"Produto / Estoque"});
    setModalTipo(tipo);
  };

  const salv=()=>{
    if(!f.descricao.trim())return alert("Informe a descrição.");
    if(!f.valor||f.valor<=0)return alert("Informe o valor.");
    setDb(prev=>{const id=prev.nextId+1;return{...prev,nextId:id,caixa:[...prev.caixa,{...f,id}]};});
    setModalTipo(null);
  };
  const del=id=>{if(!window.confirm("Excluir?"))return;setDb(prev=>({...prev,caixa:prev.caixa.filter(c=>c.id!==id)}));};
  const marcar=id=>setDb(prev=>({...prev,caixa:prev.caixa.map(c=>c.id===id?{...c,jaNoPedido:!c.jaNoPedido}:c)}));

  return(
    <div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16}}>
        <div style={{fontSize:22,fontWeight:800,color:"#111"}}>Caixa</div>
        <div style={{display:"flex",gap:8}}>
          <button onClick={()=>abrirModal("Entrada")} style={{display:"flex",alignItems:"center",
            gap:7,padding:"9px 16px",borderRadius:9,border:"2px solid #16a34a",background:"#f0fdf4",
            color:"#16a34a",fontWeight:700,fontSize:13,cursor:"pointer"}}>
            💵 + Entrada
          </button>
          <button onClick={()=>abrirModal("Saída")} style={{display:"flex",alignItems:"center",
            gap:7,padding:"9px 16px",borderRadius:9,border:"2px solid #dc2626",background:"#fef2f2",
            color:"#dc2626",fontWeight:700,fontSize:13,cursor:"pointer"}}>
            🧾 + Despesa
          </button>
        </div>
      </div>
      <div style={{marginBottom:16}}><Tabs options={FILTROS} value={filtro} onChange={setFiltro}/></div>

      {/* Aviso explicativo */}
      <Alert type="info">
        💡 As <strong>entradas de vendas</strong> entram automaticamente quando você preenche o <strong>Valor Recebido</strong> em um pedido. Use <strong>+ Entrada</strong> só para recebimentos extras (reembolso, outros). Use <strong>+ Despesa</strong> para taxas, fretes e custos avulsos.
      </Alert>

      {/* KPIs */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:14,marginBottom:16}}>
        <HCard color="#16a34a">
          <div style={{fontSize:11,color:"#9ca3af",fontWeight:700,textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:6}}>💵 ENTRADAS</div>
          <div style={{fontSize:22,fontWeight:800,color:"#16a34a"}}>{brl(totalEntradas)}</div>
          <div style={{fontSize:11,color:"#9ca3af",marginTop:4}}>
            Vendas: {brl(entAutomatic)}{totEntManual>0?` · Extra: ${brl(totEntManual)}`:""}
          </div>
        </HCard>
        <HCard color="#dc2626">
          <div style={{fontSize:11,color:"#9ca3af",fontWeight:700,textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:6}}>🧾 SAÍDAS / DESPESAS</div>
          <div style={{fontSize:22,fontWeight:800,color:"#dc2626"}}>{brl(totSaidas)}</div>
          <div style={{fontSize:11,color:"#9ca3af",marginTop:4}}>Taxas, fretes e outros custos</div>
        </HCard>
        <HCard color={saldo>=0?"#16a34a":"#dc2626"}>
          <div style={{fontSize:11,color:"#9ca3af",fontWeight:700,textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:6}}>🏦 ENTRADAS − LANÇAMENTOS</div>
          <div style={{fontSize:22,fontWeight:800,color:saldo>=0?"#16a34a":"#dc2626"}}>{brl(saldo)}</div>
          <div style={{fontSize:11,color:"#9ca3af",marginTop:4}}>Não é o caixa real: compras dos pedidos não saem daqui</div>
        </HCard>
      </div>

      {/* Recebimentos automáticos das vendas */}
      <Section title="✅ Recebimentos de Vendas (automático)">
        {pedsRecebidos.length===0
          ?<Empty msg="Nenhum recebimento de venda neste período. Marque 'Valor Recebido' nos pedidos." icon="💵"/>
          :<div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse"}}>
            <thead><tr>{["Data","Cliente","Camisa","Valor Recebido"].map(h=><th key={h} style={TH}>{h}</th>)}</tr></thead>
            <tbody>{[...pedsRecebidos].reverse().map(p=>(
              <HRow key={p.id}>
                <td style={{...TD,color:"#9ca3af"}}>{fmtData(p.data)}</td>
                <td style={{...TD,fontWeight:700}}>{p.cliente}</td>
                <td style={TD}>{p.time||p.camisa}{p.ano?` ${p.ano}`:""} {p.tamanho}</td>
                <td style={{...TD,fontWeight:800,color:"#16a34a",fontSize:15}}>+ {brl(p.valorRecebido||0)}</td>
              </HRow>
            ))}</tbody>
          </table></div>
        }
      </Section>

      {/* Despesas e entradas extras manuais */}
      <Section title="📒 Lançamentos Manuais">
        {(entManual.length+saidas.length)===0
          ?<Empty msg="Nenhum lançamento manual neste período." icon="📒"/>
          :<div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse"}}>
            <thead><tr>{["Data","Descrição","Categoria","Valor",""].map(h=><th key={h} style={TH}>{h}</th>)}</tr></thead>
            <tbody>{[...db.caixa.filter(c=>fd2(c))].reverse().map(c=>(
              <HRow key={c.id}>
                <td style={{...TD,color:"#9ca3af"}}>{fmtData(c.data)}</td>
                <td style={{...TD,fontWeight:600,color:"#111"}}>{c.descricao}</td>
                <td style={TD}>
                  <span style={{background:c.tipo==="Entrada"?"#f0fdf4":"#fef2f2",
                    color:c.tipo==="Entrada"?"#16a34a":"#dc2626",
                    border:`1px solid ${c.tipo==="Entrada"?"#bbf7d0":"#fecaca"}`,
                    padding:"2px 10px",borderRadius:20,fontSize:11,fontWeight:700}}>
                    {c.categoria||c.tipo}
                  </span>
                </td>
                <td style={{...TD,fontWeight:700,color:c.tipo==="Entrada"?"#16a34a":"#dc2626"}}>
                  {c.tipo==="Entrada"?"+ ":"- "}{brl(c.valor)}
                </td>
                <td style={{...TD,whiteSpace:"nowrap"}}>
                  {c.tipo==="Saída"&&<button onClick={()=>marcar(c.id)} title="Se este valor já está no custo de um pedido, ele não conta de novo como despesa"
                    style={{marginRight:6,padding:"6px 9px",borderRadius:7,border:"1px solid #d1d5db",cursor:"pointer",fontSize:11,fontWeight:700,
                      background:c.jaNoPedido?"#111":"#fff",color:c.jaNoPedido?"#fff":"#374151"}}>{c.jaNoPedido?"✓ Já no pedido":"Já no pedido?"}</button>}
                  <button onClick={()=>del(c.id)} style={{width:32,height:32,borderRadius:7,
                    border:"1px solid #fecaca",background:"#fef2f2",cursor:"pointer",verticalAlign:"middle",
                    display:"inline-flex",alignItems:"center",justifyContent:"center",color:"#dc2626"}}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
                  </button>
                </td>
              </HRow>
            ))}</tbody>
          </table></div>
        }
      </Section>

      {modalTipo&&(
        <Modal title={modalTipo==="Entrada"?"💵 Nova Entrada Extra":"🧾 Nova Despesa"} onClose={()=>setModalTipo(null)}>
          <Alert type={modalTipo==="Entrada"?"success":"error"}>
            {modalTipo==="Entrada"
              ?"Use para recebimentos que não são vendas cadastradas (ex: reembolso, venda avulsa)."
              :"Registre aqui custos como frete, taxa, embalagem, ferramentas, etc."}
          </Alert>
          <div style={{display:"flex",flexWrap:"wrap",gap:12,marginTop:12}}>
            <Field label="Data" half><Inp type="date" value={f.data} onChange={e=>setF(p=>({...p,data:e.target.value}))}/></Field>
            <Field label="Categoria" half>
              <Sel value={f.categoria} onChange={e=>setF(p=>({...p,categoria:e.target.value}))}>
                {(modalTipo==="Entrada"?CATS_REC:CATS_DESP).map(c=><option key={c}>{c}</option>)}
              </Sel>
            </Field>
            <Field label="Descrição"><Inp value={f.descricao} onChange={e=>setF(p=>({...p,descricao:e.target.value}))} placeholder={modalTipo==="Entrada"?"ex: Reembolso, venda extra...":"ex: Frete 4 camisas Vitória..."} autoFocus/></Field>
            <Field label="Valor (R$)"><Inp type="number" min="0" step="0.01" value={f.valor} onChange={e=>setF(p=>({...p,valor:parseFloat(e.target.value)||0}))}/></Field>
          </div>
          <MBtns onClose={()=>setModalTipo(null)} onSave={salv}
            label={modalTipo==="Entrada"?"Registrar Entrada":"Registrar Despesa"}/>
        </Modal>
      )}
    </div>
  );
}

// ── TAREFAS ──────────────────────────────────────────────────
// ── WORK (antiga "Tarefas") — centro operacional da empresa ────

// Card compacto da lista de Execução — 2 linhas, sem inchaço visual.
// ── DIAGRAMA DO OBJETIVO — nós conectados, um passo de cada vez ────
function NoEtapa({etapa,index,estado,onToggle,onEditar,onRemover,onSubir,onDescer,ultimo}){
  // estado: "feita" | "atual" | "futura"
  const [editando,setEditando]=useState(false);
  const [titulo,setTitulo]=useState(etapa.titulo);
  const [porque,setPorque]=useState(etapa.porque);
  const [h,setH]=useState(false);
  const cores={feita:{bola:"#16a34a",texto:"#9ca3af",linha:"#16a34a"},
    atual:{bola:"#5c1c2d",texto:"#111",linha:"#d1d5db"},
    futura:{bola:"#fff",texto:"#9ca3af",linha:"#d1d5db"}};
  const c=cores[estado];
  const salvar=()=>{onEditar(etapa.id,{titulo:titulo.trim()||etapa.titulo,porque:porque.trim()});setEditando(false);};
  return(
    <div style={{display:"flex",gap:12}} onMouseEnter={()=>setH(true)} onMouseLeave={()=>setH(false)}>
      <div style={{display:"flex",flexDirection:"column",alignItems:"center",flexShrink:0}}>
        <button onClick={()=>onToggle(etapa.id)} title={estado==="feita"?"Desmarcar":"Marcar como concluída"}
          style={{width:estado==="atual"?30:26,height:estado==="atual"?30:26,borderRadius:"50%",
            background:estado==="futura"?"#fff":c.bola,border:`2px solid ${c.bola}`,color:estado==="futura"?"#d1d5db":"#fff",
            display:"flex",alignItems:"center",justifyContent:"center",fontSize:estado==="atual"?13:12,
            fontWeight:700,cursor:"pointer",flexShrink:0,
            boxShadow:estado==="atual"?"0 0 0 4px #5c1c2d22":"none",transition:"all 0.15s"}}>
          {estado==="feita"?"✓":index+1}
        </button>
        {!ultimo&&<div style={{width:2,flex:1,minHeight:26,
          background:estado==="feita"?c.linha:"repeating-linear-gradient(to bottom,#d1d5db 0 4px,transparent 4px 8px)"}}/>}
      </div>
      <div style={{flex:1,paddingBottom:18,minWidth:0}}>
        {editando?(
          <div style={{display:"flex",flexDirection:"column",gap:6}}>
            <input value={titulo} onChange={e=>setTitulo(e.target.value)} autoFocus
              style={{...INP,fontWeight:700,fontSize:13.5}} placeholder="Título da etapa"/>
            <input value={porque} onChange={e=>setPorque(e.target.value)}
              style={{...INP,fontSize:12}} placeholder="Por quê? (o que essa etapa destrava)"/>
            <div style={{display:"flex",gap:6}}>
              <Btn onClick={salvar}>Salvar</Btn>
              <Btn v="danger" onClick={()=>setEditando(false)}>Cancelar</Btn>
            </div>
          </div>
        ):(
          <div onClick={()=>setEditando(true)} style={{cursor:"pointer"}}>
            <div style={{display:"flex",alignItems:"center",gap:8}}>
              <span style={{fontWeight:estado==="atual"?800:600,fontSize:estado==="atual"?14:13.5,
                color:c.texto,textDecoration:estado==="feita"?"line-through":"none"}}>{etapa.titulo}</span>
              {estado==="atual"&&<span style={{fontSize:10,fontWeight:700,color:"#5c1c2d",
                background:"#faf5f6",borderRadius:10,padding:"1px 8px",flexShrink:0}}>ETAPA ATUAL</span>}
            </div>
            {etapa.porque&&<div style={{fontSize:11.5,color:estado==="futura"?"#d1d5db":"#9ca3af",marginTop:2}}>{etapa.porque}</div>}
            {h&&(
              <div style={{display:"flex",gap:10,marginTop:6}}>
                <button onClick={e=>{e.stopPropagation();onSubir(etapa.id);}} style={{background:"none",border:"none",
                  color:"#9ca3af",fontSize:11,cursor:"pointer",padding:0}}>↑ subir</button>
                <button onClick={e=>{e.stopPropagation();onDescer(etapa.id);}} style={{background:"none",border:"none",
                  color:"#9ca3af",fontSize:11,cursor:"pointer",padding:0}}>↓ descer</button>
                <button onClick={e=>{e.stopPropagation();onRemover(etapa.id);}} style={{background:"none",border:"none",
                  color:"#dc2626",fontSize:11,cursor:"pointer",padding:0}}>remover</button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function DiagramaObjetivo({etapas,onMudar}){
  const [novaEtapa,setNovaEtapa]=useState("");
  const idx=etapas.findIndex(e=>!e.concluida);

  const toggle=id=>{
    const i=etapas.findIndex(e=>e.id===id);
    onMudar(etapas.map((e,j)=>j===i?{...e,concluida:!e.concluida}:e));
  };
  const editar=(id,patch)=>onMudar(etapas.map(e=>e.id===id?{...e,...patch}:e));
  const remover=id=>onMudar(etapas.filter(e=>e.id!==id));
  const mover=(id,dir)=>{
    const i=etapas.findIndex(e=>e.id===id);
    const j=i+dir;
    if(j<0||j>=etapas.length)return;
    const nova=[...etapas];
    [nova[i],nova[j]]=[nova[j],nova[i]];
    onMudar(nova);
  };
  const adicionar=()=>{
    if(!novaEtapa.trim())return;
    const proxId=(etapas.reduce((m,e)=>Math.max(m,e.id),0)||0)+1;
    onMudar([...etapas,{id:proxId,titulo:novaEtapa.trim(),porque:"",concluida:false}]);
    setNovaEtapa("");
  };

  return(
    <div>
      {etapas.length>0&&(
        <div style={{marginBottom:10}}>
          {etapas.map((e,i)=>(
            <NoEtapa key={e.id} etapa={e} index={i} ultimo={i===etapas.length-1}
              estado={e.concluida?"feita":i===idx?"atual":"futura"}
              onToggle={toggle} onEditar={editar} onRemover={remover} onSubir={id=>mover(id,-1)} onDescer={id=>mover(id,1)}/>
          ))}
        </div>
      )}
      <div style={{display:"flex",gap:8}}>
        <input value={novaEtapa} onChange={e=>setNovaEtapa(e.target.value)}
          onKeyDown={e=>{if(e.key==="Enter")adicionar();}}
          placeholder="+ nova etapa" style={{...INP,fontSize:12.5,padding:"7px 10px"}}/>
        <Btn onClick={adicionar}>Add</Btn>
      </div>
    </div>
  );
}

function CardExecucao({t,onToggle,onStatus,onDelete,onEdit,onFavoritar}){
  const [h,setH]=useState(false);
  const atrasada=t.status!=="Concluído"&&t.status!=="Cancelado"&&t.prazo&&t.prazo<hoje();
  const feita=t.status==="Concluído";
  return(
    <div onClick={()=>onEdit(t)} onMouseEnter={()=>setH(true)} onMouseLeave={()=>setH(false)}
      style={{display:"flex",alignItems:"center",gap:10,padding:"9px 12px",cursor:"pointer",
        border:`1px solid ${h?"#d1d5db":"#eef0f2"}`,
        borderLeft:`3px solid ${feita?"#d1d5db":COR_URGENCIA_WORK[t.urgencia]||"#111"}`,
        borderRadius:8,background:"#fff",opacity:t.status==="Cancelado"?0.55:1,transition:"all 0.12s"}}>
      <button onClick={e=>{e.stopPropagation();onToggle(t);}} style={{width:19,height:19,borderRadius:6,
        border:`2px solid ${feita?"#16a34a":"#d1d5db"}`,background:feita?"#16a34a":"none",
        cursor:"pointer",flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center",
        color:"#fff",fontSize:11}}>{feita?"✓":""}</button>
      <div style={{flex:1,minWidth:0}}>
        <div style={{fontSize:13.5,fontWeight:600,color:"#111",textAlign:"left",whiteSpace:"nowrap",
          overflow:"hidden",textOverflow:"ellipsis",textDecoration:feita?"line-through":"none"}}>
          {t.favorito?"⭐ ":""}{ICONE_AREA_WORK[t.categoria]} {t.titulo}
        </div>
        <div style={{fontSize:11.5,color:atrasada?"#dc2626":"#9ca3af",fontWeight:atrasada?700:400,
          marginTop:2,textAlign:"left"}}>
          {t.categoria} · {t.urgencia} · {t.prazo?fmtData(t.prazo):"sem data"}{atrasada?" · atrasada":""}
          {t.etapas&&t.etapas.length>0&&` · 🗺️ ${progressoEtapas(t.etapas).feitas}/${progressoEtapas(t.etapas).total}`}
        </div>
      </div>
      <div onClick={e=>e.stopPropagation()} style={{display:"flex",alignItems:"center",gap:6,flexShrink:0}}>
        <select value={t.status} onChange={e=>onStatus(t,e.target.value)}
          style={{fontSize:10.5,fontWeight:700,color:COR_STATUS_WORK[t.status],background:"#f9fafb",
            border:`1px solid ${COR_STATUS_WORK[t.status]}55`,borderRadius:20,padding:"3px 7px",cursor:"pointer"}}>
          {STATUS_WORK.map(s=><option key={s} value={s}>{s}</option>)}
        </select>
        <button onClick={()=>onFavoritar(t)} title="Favoritar" style={{background:"none",border:"none",
          cursor:"pointer",fontSize:14,color:t.favorito?"#d4af37":"#d1d5db",padding:"0 2px"}}>
          {t.favorito?"★":"☆"}
        </button>
        <button onClick={()=>onDelete(t.id)} title="Excluir" style={{background:"none",border:"none",
          cursor:"pointer",fontSize:13,color:"#d1d5db",padding:"0 2px"}}>✕</button>
      </div>
    </div>
  );
}

function PageTarefas({db,setDb}){
  const [modal,setModal]=useState(null); // null=fechado, "novo"=criando, {...tarefa}=editando
  const [filtroPrincipal,setFiltroPrincipal]=useState("todas");
  const [catFiltro,setCatFiltro]=useState("Todas");
  const [prioFiltro,setPrioFiltro]=useState("Todas");
  const [dataFiltro,setDataFiltro]=useState(null);
  const [busca,setBusca]=useState("");
  const vazio={titulo:"",descricao:"",objetivo:"",categoria:"Operacional",urgencia:"Média",prazo:"",
    status:"Pendente",responsavel:"",recorrencia:"Nenhuma",recorrenciaDias:7,projetoRelacionado:"",
    mostrarNaCentral:false,favorito:false,proximaAcao:"",observacoes:"",historico:[],etapas:[]};
  const [f,setF]=useState(vazio);
  const hj=hoje();

  const abertas=db.tarefas.filter(t=>t.status!=="Concluído"&&t.status!=="Cancelado");
  const urgentesCount=abertas.filter(t=>t.urgencia==="Crítica"||t.urgencia==="Alta").length;
  const atrasadasCount=abertas.filter(t=>t.prazo&&t.prazo<hj).length;
  const andamentoCount=db.tarefas.filter(t=>t.status==="Em Andamento").length;
  const concluidasCount=db.tarefas.filter(t=>t.status==="Concluído").length;
  const hojeCount=abertas.filter(t=>t.prazo===hj).length;
  const semana=diasDaSemanaAtual();
  const semanaCount=abertas.filter(t=>t.prazo&&t.prazo>=semana[0].data&&t.prazo<=semana[6].data).length;

  const foco=ordenarTarefasPorPrioridade(db.tarefas.filter(tarefaMereceAtencao)).slice(0,3);
  const proximasAcoes=ordenarTarefasPorPrioridade(abertas.filter(t=>t.prazo&&t.prazo>=hj)).slice(0,6);
  const backlog=abertas.filter(t=>!t.prazo);

  const INDICADORES=[
    {k:"urgentes",icon:"🔴",label:"Urgentes",valor:urgentesCount},
    {k:"atrasadas",icon:"⚠️",label:"Atrasadas",valor:atrasadasCount},
    {k:"andamento",icon:"🔵",label:"Em andamento",valor:andamentoCount},
    {k:"concluidas",icon:"🟢",label:"Concluídas",valor:concluidasCount},
    {k:"hoje",icon:"📅",label:"Hoje",valor:hojeCount},
    {k:"semana",icon:"📌",label:"Esta semana",valor:semanaCount},
  ];

  const execucao=ordenarTarefasPorPrioridade(db.tarefas.filter(t=>{
    if(catFiltro!=="Todas"&&t.categoria!==catFiltro)return false;
    if(prioFiltro!=="Todas"&&t.urgencia!==prioFiltro)return false;
    if(dataFiltro&&t.prazo!==dataFiltro)return false;
    if(busca.trim()){
      const q=busca.trim().toLowerCase();
      if(!(t.titulo||"").toLowerCase().includes(q)&&!(t.descricao||"").toLowerCase().includes(q))return false;
    }
    switch(filtroPrincipal){
      case"hoje":return t.prazo===hj&&t.status!=="Concluído"&&t.status!=="Cancelado";
      case"atrasadas":return t.prazo&&t.prazo<hj&&t.status!=="Concluído"&&t.status!=="Cancelado";
      case"urgentes":return(t.urgencia==="Crítica"||t.urgencia==="Alta")&&t.status!=="Concluído"&&t.status!=="Cancelado";
      case"andamento":return t.status==="Em Andamento";
      case"concluidas":return t.status==="Concluído";
      default:return true;
    }
  }));

  const ABAS_EXECUCAO=[{k:"todas",l:"Todas"},{k:"hoje",l:"Hoje"},{k:"atrasadas",l:"Atrasadas"},
    {k:"urgentes",l:"Urgentes"},{k:"andamento",l:"Em andamento"},{k:"concluidas",l:"Concluídas"}];

  const abrirNova=()=>{setF(vazio);setModal("novo");};
  const abrirEdicao=t=>{setF({...vazio,...t});setModal(t);};
  const salv=()=>{
    if(!f.titulo.trim())return alert("Informe o título.");
    if(modal&&modal!=="novo"){
      setDb(prev=>({...prev,tarefas:prev.tarefas.map(t=>t.id===f.id?
        {...f,historico:registrarHistorico(f,"Atividade editada")}:t)}));
    } else {
      setDb(prev=>{const id=prev.nextId+1;return{...prev,nextId:id,
        tarefas:[...prev.tarefas,{...f,id,criadoEm:hoje(),historico:[{data:hoje(),texto:"Atividade criada"}]}]};});
    }
    setF(vazio);setModal(null);
  };
  // Concluir com consciência de recorrência: gera a próxima ocorrência automática.
  const concluir=t=>setDb(prev=>{
    let tarefas=prev.tarefas.map(x=>x.id===t.id?
      {...x,status:"Concluído",historico:registrarHistorico(x,"Marcada como concluída")}:x);
    let nextId=prev.nextId;
    if(t.recorrencia&&t.recorrencia!=="Nenhuma"){
      const prox=proximaOcorrencia(t.prazo,t.recorrencia,t.recorrenciaDias);
      nextId=nextId+1;
      tarefas=[...tarefas,{...t,id:nextId,status:"Pendente",prazo:prox,
        historico:[{data:hoje(),texto:"Gerada automaticamente pela recorrência"}]}];
    }
    return{...prev,tarefas,nextId};
  });
  const toggle=t=>{
    if(t.status==="Concluído"){
      setDb(prev=>({...prev,tarefas:prev.tarefas.map(x=>x.id===t.id?
        {...x,status:"Pendente",historico:registrarHistorico(x,"Reaberta")}:x)}));
    } else concluir(t);
  };
  const mudarStatus=(t,status)=>{
    if(status==="Concluído")concluir(t);
    else setDb(prev=>({...prev,tarefas:prev.tarefas.map(x=>x.id===t.id?
      {...x,status,historico:registrarHistorico(x,`Status alterado para "${status}"`)}:x)}));
  };
  const favoritar=t=>setDb(prev=>({...prev,tarefas:prev.tarefas.map(x=>
    x.id===t.id?{...x,favorito:!x.favorito}:x)}));
  const del=id=>{if(!window.confirm("Excluir?"))return;setDb(prev=>({...prev,tarefas:prev.tarefas.filter(t=>t.id!==id)}));};
  const salvarMissao=v=>setDb(prev=>({...prev,centralComando:{...prev.centralComando,missao:v}}));
  const atualizar=()=>setDb(prev=>({...prev}));

  return(
    <div>
      {/* Header */}
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16,flexWrap:"wrap",gap:10}}>
        <div>
          <div style={{fontSize:20,fontWeight:800,color:"#111",letterSpacing:"0.3px"}}>WORK</div>
          <div style={{fontSize:12.5,color:"#9ca3af"}}>Centro operacional da T11</div>
        </div>
        <div style={{display:"flex",gap:8,alignItems:"center"}}>
          <Inp value={busca} onChange={e=>setBusca(e.target.value)} placeholder="Buscar atividade..." style={{width:180}}/>
          <button onClick={atualizar} title="Atualizar" style={{background:"#fff",border:"1px solid #e5e7eb",
            borderRadius:8,padding:"8px 10px",cursor:"pointer",fontSize:13,color:"#6b7280"}}>🔄</button>
          <Btn onClick={abrirNova}>+ Nova atividade</Btn>
        </div>
      </div>

      {/* Foco de Hoje */}
      <div style={{background:"#0d0d0d",borderRadius:12,padding:"16px 20px",marginBottom:14}}>
        <div style={{fontSize:11,color:"#a8a5b3",textTransform:"uppercase",letterSpacing:"0.5px",
          fontWeight:700,marginBottom:10}}>🎯 Foco de hoje</div>
        {foco.length===0?(
          <div>
            <div style={{fontSize:13.5,color:"#5cd680",marginBottom:10}}>✓ Nada crítico ou urgente agora.</div>
            <div style={{fontSize:10.5,color:"#a8a5b3",marginBottom:4,textTransform:"uppercase"}}>
              Objetivo do dia (aparece na Central se nada mais urgente surgir)
            </div>
            <CampoEditavel valor={db.centralComando.missao} placeholder="Qual sua prioridade hoje?"
              onSalvar={salvarMissao}/>
          </div>
        ):(
          <div style={{display:"flex",flexDirection:"column",gap:8}}>
            {foco.map(t=>{
              const atrasada=t.prazo&&t.prazo<hj;
              return(
                <div key={t.id} style={{display:"flex",alignItems:"center",gap:10,background:"#1a1416",
                  borderRadius:9,padding:"10px 12px"}}>
                  <span style={{width:7,height:7,borderRadius:"50%",flexShrink:0,background:COR_URGENCIA_WORK[t.urgencia]}}/>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontSize:14,fontWeight:700,color:"#fff"}}>{t.titulo}</div>
                    <div style={{fontSize:11.5,color:"#a8a5b3",marginTop:2}}>
                      {t.urgencia==="Crítica"?"🔴":"🟠"} {t.urgencia} · {atrasada?"atrasada":t.prazo===hj?"hoje":fmtData(t.prazo)} · 📍 {t.categoria}
                    </div>
                  </div>
                  <button onClick={()=>concluir(t)} style={{background:"#274d3a",color:"#7ee0a8",border:"none",
                    borderRadius:6,padding:"5px 11px",fontSize:11.5,fontWeight:700,cursor:"pointer",flexShrink:0}}>
                    ✓ Concluir
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Resumo operacional — clicável, filtra a Execução */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(6,minmax(0,1fr))",gap:8,marginBottom:14}}>
        {INDICADORES.map(ind=>(
          <div key={ind.k} onClick={()=>setFiltroPrincipal(filtroPrincipal===ind.k?"todas":ind.k)}
            style={{background:"#fff",border:`1px solid ${filtroPrincipal===ind.k?"#5c1c2d":"#e5e7eb"}`,
              borderRadius:9,padding:"9px 10px",cursor:"pointer",transition:"all 0.12s"}}>
            <div style={{fontSize:11,color:"#9ca3af"}}>{ind.icon} {ind.label}</div>
            <div style={{fontSize:18,fontWeight:800,color:"#111",marginTop:2}}>{ind.valor}</div>
          </div>
        ))}
      </div>

      {/* Áreas — navegação compacta, não cards grandes */}
      <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:14}}>
        {CATEGORIAS_WORK.map(area=>{
          const n=abertas.filter(t=>t.categoria===area).length;
          const ativo=catFiltro===area;
          return(
            <button key={area} onClick={()=>setCatFiltro(ativo?"Todas":area)}
              style={{background:ativo?"#5c1c2d":"#fff",color:ativo?"#fff":"#374151",
                border:`1px solid ${ativo?"#5c1c2d":"#e5e7eb"}`,borderRadius:20,padding:"6px 13px",
                fontSize:12.5,fontWeight:600,cursor:"pointer",display:"flex",alignItems:"center",gap:5}}>
              {ICONE_AREA_WORK[area]} {area} <span style={{opacity:0.7}}>· {n}</span>
            </button>
          );
        })}
      </div>

      {/* Semana — visão operacional rápida, sem calendário gigante */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(7,minmax(0,1fr))",gap:6,marginBottom:16}}>
        {semana.map(dia=>{
          const n=abertas.filter(t=>t.prazo===dia.data).length;
          const ativo=dataFiltro===dia.data;
          const ehHoje=dia.data===hj;
          return(
            <button key={dia.data} onClick={()=>setDataFiltro(ativo?null:dia.data)}
              style={{background:ativo?"#5c1c2d":"#fff",border:`1px solid ${ehHoje&&!ativo?"#d4af37":ativo?"#5c1c2d":"#e5e7eb"}`,
                borderRadius:9,padding:"8px 4px",cursor:"pointer",textAlign:"center"}}>
              <div style={{fontSize:10,fontWeight:700,color:ativo?"#fff":"#9ca3af"}}>{dia.label}</div>
              <div style={{fontSize:16,fontWeight:800,color:ativo?"#fff":n>0?"#111":"#d1d5db",marginTop:2}}>{n}</div>
            </button>
          );
        })}
      </div>

      {/* Execução + coluna lateral */}
      <div style={{display:"grid",gridTemplateColumns:"1.7fr 1fr",gap:16,alignItems:"start"}}>
        <Section title="EXECUÇÃO" action={
          <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
            <div style={{width:130}}>
              <Sel value={prioFiltro} onChange={e=>setPrioFiltro(e.target.value)}>
                <option value="Todas">Prioridade</option>
                {URGENCIAS_WORK.map(u=><option key={u} value={u}>{u}</option>)}
              </Sel>
            </div>
            <Tabs options={ABAS_EXECUCAO} value={filtroPrincipal} onChange={setFiltroPrincipal}/>
          </div>
        }>
          {execucao.length===0?<Empty msg="Nenhuma atividade encontrada com esses filtros." icon="💻"/>:(
            <div style={{display:"flex",flexDirection:"column",gap:6}}>
              {execucao.map(t=><CardExecucao key={t.id} t={t} onToggle={toggle} onStatus={mudarStatus}
                onDelete={del} onEdit={abrirEdicao} onFavoritar={favoritar}/>)}
            </div>
          )}
        </Section>

        <div style={{display:"flex",flexDirection:"column",gap:14}}>
          <Section title="🚀 Próximas Ações">
            {proximasAcoes.length===0?<div style={{fontSize:13,color:"#9ca3af"}}>Nada agendado por enquanto.</div>:(
              <div style={{display:"flex",flexDirection:"column",gap:8}}>
                {proximasAcoes.map(t=>(
                  <div key={t.id} onClick={()=>abrirEdicao(t)} style={{cursor:"pointer"}}>
                    <div style={{fontSize:10.5,color:"#9ca3af",textTransform:"uppercase",fontWeight:700}}>{rotuloDia(t.prazo)}</div>
                    <div style={{fontSize:13,color:"#111",fontWeight:600}}>{t.titulo}</div>
                  </div>
                ))}
              </div>
            )}
          </Section>

          <Section title="🗂 Backlog">
            {backlog.length===0?<div style={{fontSize:13,color:"#9ca3af"}}>Sem ideias em espera.</div>:(
              <div style={{display:"flex",flexDirection:"column",gap:6}}>
                {backlog.map(t=>(
                  <div key={t.id} onClick={()=>abrirEdicao(t)} style={{fontSize:12.5,color:"#374151",
                    cursor:"pointer",padding:"4px 0"}}>{ICONE_AREA_WORK[t.categoria]} {t.titulo}</div>
                ))}
              </div>
            )}
          </Section>
        </div>
      </div>

      {modal&&<Modal title={modal==="novo"?"Nova Atividade":"Detalhes da Atividade"} onClose={()=>setModal(null)} wide>
        <div style={{display:"flex",flexWrap:"wrap",gap:12}}>
          <Field label="O que precisa ser feito?"><Inp value={f.titulo} onChange={e=>setF(p=>({...p,titulo:e.target.value}))}
            placeholder="Título" autoFocus/></Field>
          <Field label="Por quê? (objetivo)"><Inp value={f.objetivo} onChange={e=>setF(p=>({...p,objetivo:e.target.value}))}
            placeholder="Por que essa atividade importa?"/></Field>
          <Field label="Descrição"><Inp value={f.descricao} onChange={e=>setF(p=>({...p,descricao:e.target.value}))}
            placeholder="Detalhes (opcional)"/></Field>
          <Field label="Área" third><Sel value={f.categoria} onChange={e=>setF(p=>({...p,categoria:e.target.value}))}>
            {CATEGORIAS_WORK.map(c=><option key={c}>{c}</option>)}</Sel></Field>
          <Field label="Prioridade" third><Sel value={f.urgencia} onChange={e=>setF(p=>({...p,urgencia:e.target.value}))}>
            {URGENCIAS_WORK.map(u=><option key={u}>{u}</option>)}</Sel></Field>
          <Field label="Status" third><Sel value={f.status} onChange={e=>setF(p=>({...p,status:e.target.value}))}>
            {STATUS_WORK.map(s=><option key={s}>{s}</option>)}</Sel></Field>
          <Field label="Prazo" third><Inp type="date" value={f.prazo} onChange={e=>setF(p=>({...p,prazo:e.target.value}))}/></Field>
          <Field label="Projeto relacionado" third><Inp value={f.projetoRelacionado}
            onChange={e=>setF(p=>({...p,projetoRelacionado:e.target.value}))} placeholder="Opcional"/></Field>
          <Field label="Mostrar na Central?" third><Sel value={f.mostrarNaCentral?"Sim":"Não"}
            onChange={e=>setF(p=>({...p,mostrarNaCentral:e.target.value==="Sim"}))}>
            <option>Não</option><option>Sim</option></Sel></Field>
          <Field label="Recorrência" third><Sel value={f.recorrencia} onChange={e=>setF(p=>({...p,recorrencia:e.target.value}))}>
            {RECORRENCIAS_WORK.map(r=><option key={r}>{r}</option>)}</Sel></Field>
          {f.recorrencia==="Personalizada"&&
            <Field label="A cada quantos dias" third><Inp type="number" min="1" value={f.recorrenciaDias}
              onChange={e=>setF(p=>({...p,recorrenciaDias:Number(e.target.value)||1}))}/></Field>}
          <Field label="Próxima ação"><Inp value={f.proximaAcao} onChange={e=>setF(p=>({...p,proximaAcao:e.target.value}))}
            placeholder="Qual o próximo passo concreto?"/></Field>
          <Field label="Observações"><Inp value={f.observacoes} onChange={e=>setF(p=>({...p,observacoes:e.target.value}))}
            placeholder="Campo livre"/></Field>
          <Field label="Responsável (em breve)" half><Inp value={f.responsavel}
            onChange={e=>setF(p=>({...p,responsavel:e.target.value}))} placeholder="Ainda de uso pessoal"/></Field>
        </div>

        <div style={{marginTop:16,paddingTop:14,borderTop:"1px solid #f0f0f0"}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
            <div style={{fontSize:11,color:"#9ca3af",textTransform:"uppercase",fontWeight:700}}>
              🗺️ Etapas do objetivo <span style={{textTransform:"none",fontWeight:400}}>(opcional — vira um mapa de passos)</span>
            </div>
            {modal!=="novo"&&f.etapas&&f.etapas.length>0&&(
              <button onClick={()=>setDb(prev=>({...prev,centralComando:{...prev.centralComando,
                objetivoAtivoId:prev.centralComando.objetivoAtivoId===f.id?null:f.id}}))}
                style={{background:"none",border:"1px solid #e5e7eb",borderRadius:20,padding:"3px 11px",
                  fontSize:11,fontWeight:700,cursor:"pointer",
                  color:db.centralComando.objetivoAtivoId===f.id?"#5c1c2d":"#9ca3af"}}>
                {db.centralComando.objetivoAtivoId===f.id?"★ Objetivo ativo na Central":"☆ Definir como ativo na Central"}
              </button>
            )}
          </div>
          <DiagramaObjetivo etapas={f.etapas||[]} onMudar={etapas=>setF(p=>({...p,etapas}))}/>
        </div>

        {modal!=="novo"&&f.historico&&f.historico.length>0&&(
          <div style={{marginTop:16,paddingTop:14,borderTop:"1px solid #f0f0f0"}}>
            <div style={{fontSize:11,color:"#9ca3af",textTransform:"uppercase",fontWeight:700,marginBottom:8}}>Histórico</div>
            <div style={{display:"flex",flexDirection:"column",gap:4,maxHeight:120,overflowY:"auto"}}>
              {[...f.historico].reverse().map((h,i)=>(
                <div key={i} style={{fontSize:12,color:"#6b7280"}}>
                  <span style={{color:"#9ca3af"}}>{fmtData(h.data)}</span> — {h.texto}
                </div>
              ))}
            </div>
          </div>
        )}
        <MBtns onClose={()=>setModal(null)} onSave={salv}/>
      </Modal>}
    </div>
  );
}

// ── FORNECEDOR ────────────────────────────────────────────────
function PageFornecedor({db,setDb}){
  const [modal,setModal]=useState(null);
  const [f,setF]=useState({data:hoje(),cliente:"",time:"",uniforme:"Uniforme 1",tamanho:"M",qtd:1,precoVenda:0,status:"Lista de Espera",custoProduto:0,custoTaxa:0,obs:""});
  const s=(k,v)=>setF(p=>({...p,[k]:v}));const n=(k,v)=>s(k,parseFloat(v)||0);
  const abrirN=()=>{setF({data:hoje(),cliente:"",time:"",uniforme:"Uniforme 1",tamanho:"M",qtd:1,precoVenda:0,status:"Lista de Espera",custoProduto:0,custoTaxa:0,obs:""});setModal("novo");};
  const abrirE=item=>{setF({...item});setModal("editar");};
  const salv=()=>{if(!f.time?.trim())return alert("Informe a camisa.");setDb(prev=>{if(modal==="editar")return{...prev,pedidosFornecedor:prev.pedidosFornecedor.map(p=>p.id===f.id?f:p)};const id=prev.nextId+1;return{...prev,nextId:id,pedidosFornecedor:[...prev.pedidosFornecedor,{...f,id}]};});setModal(null);};
  const del=id=>{if(!window.confirm("Excluir?"))return;setDb(prev=>({...prev,pedidosFornecedor:prev.pedidosFornecedor.filter(p=>p.id!==id)}));};
  const mover=(id,st)=>setDb(prev=>({...prev,pedidosFornecedor:prev.pedidosFornecedor.map(p=>p.id===id?{...p,status:st}:p)}));
  const times=[...new Set([...db.produtos.map(p=>p.time||p.nome).filter(Boolean),...TIMES])].filter((v,i,a)=>a.indexOf(v)===i);
  const grupos=ST_FORN.reduce((acc,st)=>{acc[st]=db.pedidosFornecedor.filter(p=>p.status===st);return acc;},{});
  return(
    <div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:12,marginBottom:16}}>
        {ST_FORN.map(st=><KPI key={st} label={st} value={grupos[st].length} color={st==="Chegou - Vendido"?"#16a34a":"#111"}/>)}
      </div>
      <div style={{display:"flex",justifyContent:"flex-end",marginBottom:16}}><Btn onClick={abrirN}>+ Novo Pedido</Btn></div>
      {db.pedidosFornecedor.length===0&&(
        <Section>
          <Empty msg="Nenhum pedido de fornecedor cadastrado." icon="🚚"/>
        </Section>
      )}
      {ST_FORN.map(st=>grupos[st].length===0?null:(
        <Section key={st} title={<span style={{display:"flex",alignItems:"center",gap:10}}><Badge status={st}/><span style={{fontSize:13,color:"#9ca3af"}}>{grupos[st].length} item{grupos[st].length>1?"s":""}</span></span>}>
          <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse"}}>
            <thead><tr>{["Data","Cliente","Camisa","Tam.","Qtd","Preço Venda","Custo","Status",""].map(h=><th key={h} style={TH}>{h}</th>)}</tr></thead>
            <tbody>{grupos[st].map(p=>{
              const ct=r(((p.custoProduto||0)+(p.custoTaxa||0))*(p.qtd||1));
              return(
                <HRow key={p.id}>
                  <td style={{...TD,color:"#9ca3af"}}>{fmtData(p.data)}</td>
                  <td style={{...TD,fontWeight:700,color:"#111"}}>{p.cliente||"—"}</td>
                  <td style={TD}>{p.time} {p.uniforme&&<span style={{color:"#9ca3af"}}>({p.uniforme})</span>}</td>
                  <td style={TD}>{p.tamanho}</td>
                  <td style={{...TD,textAlign:"center"}}>{p.qtd}</td>
                  <td style={{...TD,fontWeight:700}}>{brl(p.precoVenda)}</td>
                  <td style={TD}>{brl(ct)}</td>
                  <td style={TD}>
                    <select value={p.status} onChange={e=>mover(p.id,e.target.value)}
                      style={{...INP,width:160,padding:"5px 8px",fontSize:12}}>
                      {ST_FORN.map(s2=><option key={s2}>{s2}</option>)}
                    </select>
                  </td>
                  <td style={TD}><div style={{display:"flex",gap:5}}>
                    <Btn v="sm" onClick={()=>abrirE(p)}>✏</Btn>
                    <Btn v="danger" onClick={()=>del(p.id)}>🗑</Btn>
                  </div></td>
                </HRow>
              );
            })}</tbody>
          </table></div>
        </Section>
      ))}
      {(modal==="novo"||modal==="editar")&&(
        <Modal title={modal==="editar"?"Editar Pedido Fornecedor":"Novo Pedido Fornecedor"} onClose={()=>setModal(null)}>
          <div style={{display:"flex",flexWrap:"wrap",gap:12}}>
            <Field label="Data" half><Inp type="date" value={f.data} onChange={e=>s("data",e.target.value)}/></Field>
            <Field label="Status" half><Sel value={f.status} onChange={e=>s("status",e.target.value)}>{ST_FORN.map(st=><option key={st}>{st}</option>)}</Sel></Field>
            <Field label="Cliente (opcional)"><Inp value={f.cliente} onChange={e=>s("cliente",e.target.value)} placeholder="Se já tem cliente reservado"/></Field>
            <Field label="Time / Camisa" half>
              <Inp list="lst-tf" value={f.time} onChange={e=>s("time",e.target.value)} placeholder="ex: Bahia" autoFocus/>
              <datalist id="lst-tf">{times.map(t=><option key={t} value={t}/>)}</datalist>
            </Field>
            <Field label="Uniforme" half><Sel value={f.uniforme} onChange={e=>s("uniforme",e.target.value)}>{UNIFORMES.map(u=><option key={u}>{u}</option>)}</Sel></Field>
            <Field label="Tamanho" third><Sel value={f.tamanho} onChange={e=>s("tamanho",e.target.value)}>{TAMANHOS.map(t=><option key={t}>{t}</option>)}</Sel></Field>
            <Field label="Quantidade" third><Inp type="number" min="1" value={f.qtd} onChange={e=>n("qtd",e.target.value)}/></Field>
            <Field label="Preço de Venda" third><Inp type="number" min="0" step="0.01" value={f.precoVenda} onChange={e=>n("precoVenda",e.target.value)}/></Field>
            <Field label="Custo Produto" half><Inp type="number" min="0" step="0.01" value={f.custoProduto} onChange={e=>n("custoProduto",e.target.value)}/></Field>
            <Field label="Custo Taxa" half><Inp type="number" min="0" step="0.01" value={f.custoTaxa} onChange={e=>n("custoTaxa",e.target.value)}/></Field>
            <Field label="Observação"><Inp value={f.obs} onChange={e=>s("obs",e.target.value)} placeholder="ex: encomenda especial..."/></Field>
          </div>
          <MBtns onClose={()=>setModal(null)} onSave={salv}/>
        </Modal>
      )}
    </div>
  );
}
// ── ECOSSISTEMA — novas fontes de renda além das camisas ───────
const STATUS_PROJETO=["Planejamento","Em Andamento","Ativo","Pausado"];
const COR_STATUS_PROJETO={Planejamento:"#9ca3af",["Em Andamento"]:"#2563eb",Ativo:"#16a34a",Pausado:"#dc2626"};

function CardProjeto({projeto,setDb,onDelete}){
  const [novaEtapa,setNovaEtapa]=useState("");
  const [editandoDesc,setEditandoDesc]=useState(false);
  const [desc,setDesc]=useState(projeto.descricao);
  const total=projeto.etapas.length;
  const feitas=projeto.etapas.filter(e=>e.feita).length;
  const prog=total>0?Math.round((feitas/total)*100):null;

  const atualizar=patch=>setDb(prev=>({...prev,ecossistema:{...prev.ecossistema,
    projetos:prev.ecossistema.projetos.map(p=>p.id===projeto.id?{...p,...patch}:p)}}));

  const toggleEtapa=eid=>atualizar({etapas:projeto.etapas.map(e=>e.id===eid?{...e,feita:!e.feita}:e)});
  const delEtapa=eid=>atualizar({etapas:projeto.etapas.filter(e=>e.id!==eid)});
  const addEtapa=()=>{
    if(!novaEtapa.trim())return;
    const proxId=(projeto.etapas.reduce((m,e)=>Math.max(m,e.id),0)||0)+1;
    atualizar({etapas:[...projeto.etapas,{id:proxId,titulo:novaEtapa.trim(),feita:false}]});
    setNovaEtapa("");
  };
  const salvarDesc=()=>{atualizar({descricao:desc});setEditandoDesc(false);};

  return(
    <div style={{background:"#fff",border:"1px solid #e5e7eb",borderRadius:12,padding:"18px 20px"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:10,marginBottom:8}}>
        <div style={{fontSize:16,fontWeight:800,color:"#111"}}>{projeto.nome}</div>
        <div style={{display:"flex",gap:8,alignItems:"center",flexShrink:0}}>
          <select value={projeto.status} onChange={e=>atualizar({status:e.target.value})}
            style={{fontSize:11,fontWeight:700,color:COR_STATUS_PROJETO[projeto.status],
              background:"#f9fafb",border:`1px solid ${COR_STATUS_PROJETO[projeto.status]}55`,
              borderRadius:20,padding:"4px 10px",cursor:"pointer"}}>
            {STATUS_PROJETO.map(s=><option key={s} value={s}>{s}</option>)}
          </select>
          <Btn v="danger" onClick={()=>onDelete(projeto.id)}>🗑</Btn>
        </div>
      </div>

      {editandoDesc?(
        <input autoFocus value={desc} onChange={e=>setDesc(e.target.value)}
          onBlur={salvarDesc} onKeyDown={e=>{if(e.key==="Enter")salvarDesc();}}
          style={{...INP,marginBottom:10}}/>
      ):(
        <div onClick={()=>setEditandoDesc(true)} style={{fontSize:13,color:"#6b7280",marginBottom:10,cursor:"pointer"}}>
          {projeto.descricao||"Clique para adicionar uma descrição"}
        </div>
      )}

      {prog!==null&&(
        <div style={{marginBottom:12}}>
          <div style={{display:"flex",justifyContent:"space-between",fontSize:11,color:"#9ca3af",marginBottom:4}}>
            <span>Progresso</span><span>{feitas}/{total} etapas · {prog}%</span>
          </div>
          <div style={{height:6,background:"#f3f4f6",borderRadius:4,overflow:"hidden"}}>
            <div style={{width:`${prog}%`,height:"100%",background:"#5c1c2d",transition:"width 0.3s"}}/>
          </div>
        </div>
      )}

      {total>0&&(
        <div style={{display:"flex",flexDirection:"column",gap:6,marginBottom:10}}>
          {projeto.etapas.map(e=>{
            return(
              <div key={e.id}
                style={{display:"flex",alignItems:"center",gap:10,padding:"6px 4px",borderRadius:6,
                  background:"transparent"}}>
                <button onClick={()=>toggleEtapa(e.id)} style={{width:18,height:18,borderRadius:5,
                  border:`2px solid ${e.feita?"#16a34a":"#d1d5db"}`,background:e.feita?"#16a34a":"none",
                  cursor:"pointer",flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center",
                  color:"#fff",fontSize:11}}>{e.feita?"✓":""}</button>
                <span style={{flex:1,fontSize:13,color:e.feita?"#9ca3af":"#374151",
                  textDecoration:e.feita?"line-through":"none"}}>{e.titulo}</span>
                {<span onClick={()=>delEtapa(e.id)} style={{cursor:"pointer",color:"#d1d5db",fontSize:13}}>✕</span>}
              </div>
            );
          })}
        </div>
      )}

      <div style={{display:"flex",gap:8}}>
        <input value={novaEtapa} onChange={e=>setNovaEtapa(e.target.value)}
          onKeyDown={e=>{if(e.key==="Enter")addEtapa();}}
          placeholder="+ nova etapa" style={{...INP,fontSize:12,padding:"7px 10px"}}/>
        <Btn v="sm" onClick={addEtapa}>Add</Btn>
      </div>
    </div>
  );
}

function PageEcossistema({db,setDb}){
  const [modal,setModal]=useState(false);
  const [f,setF]=useState({nome:"",descricao:""});
  const projetos=db.ecossistema.projetos;
  const totalEtapas=projetos.reduce((a,p)=>a+p.etapas.length,0);
  const etapasFeitas=projetos.reduce((a,p)=>a+p.etapas.filter(e=>e.feita).length,0);
  const emAndamento=projetos.filter(p=>p.status==="Em Andamento"||p.status==="Ativo").length;

  const addProjeto=()=>{
    if(!f.nome.trim())return alert("Dê um nome ao projeto.");
    setDb(prev=>{
      const proxId=(prev.ecossistema.projetos.reduce((m,p)=>Math.max(m,p.id),0)||0)+1;
      return{...prev,ecossistema:{...prev.ecossistema,projetos:[...prev.ecossistema.projetos,
        {id:proxId,nome:f.nome.trim(),descricao:f.descricao.trim(),status:"Planejamento",etapas:[]}]}};
    });
    setF({nome:"",descricao:""});setModal(false);
  };
  const delProjeto=id=>{
    if(!window.confirm("Excluir este projeto e todas as etapas dele?"))return;
    setDb(prev=>({...prev,ecossistema:{...prev.ecossistema,
      projetos:prev.ecossistema.projetos.filter(p=>p.id!==id)}}));
  };

  return(
    <div>
      <div style={{marginBottom:16}}>
        <div style={{fontSize:22,fontWeight:800,color:"#111"}}>Ecossistema</div>
        <div style={{fontSize:13,color:"#9ca3af"}}>Novas fontes de renda além das camisas</div>
      </div>

      <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:12,marginBottom:16}}>
        <KPI label="Projetos" value={projetos.length} color="#111"/>
        <KPI label="Em andamento / ativos" value={emAndamento} color="#2563eb"/>
        <KPI label="Etapas concluídas" value={`${etapasFeitas}/${totalEtapas}`} color="#16a34a"/>
      </div>

      <div style={{display:"flex",justifyContent:"flex-end",marginBottom:16}}>
        <Btn onClick={()=>setModal(true)}>+ Novo Projeto</Btn>
      </div>

      {projetos.length===0?<Empty msg="Nenhum projeto cadastrado ainda." icon="🚀"/>:(
        <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:14}}>
          {projetos.map(p=><CardProjeto key={p.id} projeto={p} setDb={setDb} onDelete={delProjeto}/>)}
        </div>
      )}

      {modal&&<Modal title="Novo Projeto" onClose={()=>setModal(false)}>
        <div style={{display:"flex",flexWrap:"wrap",gap:12}}>
          <Field label="Nome do projeto"><Inp value={f.nome} onChange={e=>setF(p=>({...p,nome:e.target.value}))}
            placeholder="ex: Loja de acessórios" autoFocus/></Field>
          <Field label="Descrição (opcional)"><Inp value={f.descricao} onChange={e=>setF(p=>({...p,descricao:e.target.value}))}
            placeholder="Do que se trata esse projeto?"/></Field>
        </div>
        <MBtns onClose={()=>setModal(false)} onSave={addProjeto}/>
      </Modal>}
    </div>
  );
}
// ── CRM — cadastro de clientes, histórico e linha do tempo ──────
const CLIENTE_VAZIO={nome:"",telefone:"",cidade:"",instagram:"",observacoes:"",origem:"Futebol",
  status:"Ativo",creditoLimite:0,valorEmAberto:0,situacaoPagamento:"Neutro",estagioComercial:"Interessado"};

function ModalCliente({inicial,onClose,onSave}){
  const [f,setF]=useState(inicial?{...CLIENTE_VAZIO,...inicial}:{...CLIENTE_VAZIO});
  const s=(k,v)=>setF(p=>({...p,[k]:v}));
  const salvar=()=>{
    if(!f.nome.trim())return alert("Informe o nome.");
    if(!f.origem)return alert("Origem é obrigatória — é o que vamos medir.");
    onSave(f);
  };
  return(
    <Modal title={inicial?"Editar Cliente":"Novo Cliente"} onClose={onClose} wide>
      <div style={{display:"flex",flexWrap:"wrap",gap:12}}>
        <Field label="Nome" half><Inp value={f.nome} onChange={e=>s("nome",e.target.value)} autoFocus/></Field>
        <Field label="Telefone" half><Inp value={f.telefone} onChange={e=>s("telefone",e.target.value)} placeholder="(xx) xxxxx-xxxx"/></Field>
        <Field label="Cidade" third><Inp value={f.cidade} onChange={e=>s("cidade",e.target.value)}/></Field>
        <Field label="Instagram (opcional)" third><Inp value={f.instagram} onChange={e=>s("instagram",e.target.value)} placeholder="@usuario"/></Field>
        <Field label="Origem" third><Sel value={f.origem} onChange={e=>s("origem",e.target.value)}>
          {ORIGENS_CLIENTE.map(o=><option key={o}>{o}</option>)}</Sel></Field>
        <Field label="Estágio comercial" third><Sel value={f.estagioComercial} onChange={e=>s("estagioComercial",e.target.value)}>
          {ESTAGIOS_COMERCIAIS.map(o=><option key={o}>{o}</option>)}</Sel></Field>
        <Field label="Observações"><Inp value={f.observacoes} onChange={e=>s("observacoes",e.target.value)}
          placeholder='Ex: "Prefere tamanho G", "Paga no Pix"'/></Field>
        <Field label="Status" third><Sel value={f.status} onChange={e=>s("status",e.target.value)}>
          {STATUS_CLIENTE.map(o=><option key={o}>{o}</option>)}</Sel></Field>
        <Field label="Limite de crédito" third><Inp type="number" min="0" value={f.creditoLimite}
          onChange={e=>s("creditoLimite",Number(e.target.value)||0)}/></Field>
        <Field label="Situação de pagamento" half><Sel value={f.situacaoPagamento} onChange={e=>s("situacaoPagamento",e.target.value)}>
          {SITUACAO_PAGAMENTO.map(o=><option key={o}>{o}</option>)}</Sel></Field>
      </div>
      <MBtns onClose={onClose} onSave={salvar}/>
    </Modal>
  );
}

function ModalTarefaCliente({cliente,onClose,onSave}){
  const [f,setF]=useState({titulo:"",categoria:"Operacional",urgencia:"Média",prazo:""});
  const s=(k,v)=>setF(p=>({...p,[k]:v}));
  const salvar=()=>{if(!f.titulo.trim())return alert("Informe o título.");onSave(f);};
  return(
    <Modal title={`Nova tarefa — ${cliente.nome}`} onClose={onClose}>
      <div style={{display:"flex",flexWrap:"wrap",gap:12}}>
        <Field label="Título"><Inp value={f.titulo} onChange={e=>s("titulo",e.target.value)}
          placeholder='Ex: "Avisar chegada Bahia"' autoFocus/></Field>
        <Field label="Categoria" third><Sel value={f.categoria} onChange={e=>s("categoria",e.target.value)}>
          {CATEGORIAS_WORK.map(c=><option key={c}>{c}</option>)}</Sel></Field>
        <Field label="Urgência" third><Sel value={f.urgencia} onChange={e=>s("urgencia",e.target.value)}>
          {URGENCIAS_WORK.map(u=><option key={u}>{u}</option>)}</Sel></Field>
        <Field label="Prazo" third><Inp type="date" value={f.prazo} onChange={e=>s("prazo",e.target.value)}/></Field>
      </div>
      <MBtns onClose={onClose} onSave={salvar}/>
    </Modal>
  );
}

function PageClienteDetalhe({cliente,db,setDb,onVoltar,onNavigate}){
  const [modalEdit,setModalEdit]=useState(false);
  const [modalTarefa,setModalTarefa]=useState(false);
  const historico=pedidosDoCliente(cliente,db.pedidos).sort((a,b)=>(b.data||"").localeCompare(a.data||""));
  const timeline=timelineCliente(cliente,db.pedidos).reverse();
  const tarefasCliente=db.tarefas.filter(t=>t.clienteId===cliente.id);

  // Resumo — tudo calculado a partir dos Pedidos, nada digitado de novo aqui.
  const totalCompras=historico.length;
  const totalGasto=r(historico.reduce((a,p)=>a+(p.precoVenda||0)*(p.qtd||1),0));
  const lucroGerado=r(historico.reduce((a,p)=>a+lucroPedido(p),0));
  const ticketMedio=totalCompras>0?r(totalGasto/totalCompras):0;
  const dataUltimaCompra=ultimaCompraCliente(cliente,db.pedidos);

  const salvarEdit=f=>{
    setDb(prev=>({...prev,clientes:prev.clientes.map(c=>c.id===cliente.id?{...c,...f}:c)}));
    setModalEdit(false);
  };
  const criarTarefa=f=>{
    setDb(prev=>{const id=prev.nextId+1;return{...prev,nextId:id,tarefas:[...prev.tarefas,
      {id,titulo:f.titulo,descricao:"",categoria:f.categoria,urgencia:f.urgencia,prazo:f.prazo,
        status:"Pendente",responsavel:"",recorrencia:"Nenhuma",clienteId:cliente.id,clienteNome:cliente.nome}]};});
    setModalTarefa(false);
  };

  const tile=(label,value,color="#111")=>(
    <div style={{background:"#f9fafb",border:"1px solid #f0f0f0",borderRadius:8,padding:"10px 12px"}}>
      <div style={{fontSize:10.5,color:"#9ca3af",marginBottom:3,textTransform:"uppercase",letterSpacing:"0.3px"}}>{label}</div>
      <div style={{fontSize:14,fontWeight:700,color}}>{value}</div>
    </div>
  );

  return(
    <div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:16}}>
        <button onClick={onVoltar} style={{background:"none",border:"none",color:"#6b7280",
          fontSize:13,cursor:"pointer",padding:0,marginBottom:8,display:"flex",alignItems:"center",gap:4}}>
          ← Voltar para Clientes
        </button>
        <Btn onClick={()=>setModalEdit(true)}>✎ Editar</Btn>
      </div>

      <div style={{background:"#fff",border:"1px solid #e5e7eb",borderRadius:12,padding:"18px 20px",marginBottom:16}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",flexWrap:"wrap",gap:12,marginBottom:16}}>
          <div>
            <div style={{display:"flex",alignItems:"center",gap:8}}>
              <div style={{fontSize:20,fontWeight:800,color:"#111"}}>{cliente.nome}</div>
              <span style={{fontSize:11,fontWeight:700,color:COR_ESTAGIO_COMERCIAL[cliente.estagioComercial],
                background:"#f9fafb",border:`1px solid ${COR_ESTAGIO_COMERCIAL[cliente.estagioComercial]}55`,
                borderRadius:20,padding:"2px 9px"}}>{cliente.estagioComercial}</span>
            </div>
            <div style={{fontSize:13,color:"#6b7280",marginTop:4}}>
              {cliente.telefone&&<>📞 {cliente.telefone} · </>}Status: <b>{cliente.status}</b>
            </div>
            {cliente.observacoes&&<div style={{fontSize:13,color:"#374151",marginTop:8,fontStyle:"italic"}}>
              "{cliente.observacoes}"</div>}
          </div>
          {deveCliente(cliente,db.pedidos)>0&&<span style={{fontSize:11,fontWeight:700,padding:"4px 10px",
            borderRadius:20,background:"#fef2f2",border:"1px solid #fecaca",color:"#dc2626",flexShrink:0}}>
            Deve {brl(deveCliente(cliente,db.pedidos))}</span>}
        </div>

        <div style={{fontSize:11,color:"#9ca3af",marginBottom:8,textTransform:"uppercase",
          letterSpacing:"0.4px",fontWeight:700}}>📊 Resumo</div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:8}}>
          {tile("Nome",cliente.nome)}
          {tile("Origem",cliente.origem)}
          {tile("Cliente desde",fmtData(cliente.criadoEm))}
          {tile("Última compra",dataUltimaCompra?fmtData(dataUltimaCompra):"—")}
          {tile("Total gasto",brl(totalGasto))}
          {tile("Lucro gerado",brl(lucroGerado),lucroGerado>=0?"#16a34a":"#dc2626")}
          {tile("Nº de compras",totalCompras)}
          {tile("Ticket médio",brl(ticketMedio))}
          {tile("Situação",cliente.situacaoPagamento,COR_SITUACAO_PAGAMENTO[cliente.situacaoPagamento])}
        </div>
      </div>

      <div style={{display:"grid",gridTemplateColumns:"1.3fr 1fr",gap:16}}>
        <div style={{display:"flex",flexDirection:"column",gap:16}}>
          <Section title="🧾 Histórico de Compras">
            {historico.length===0?<Empty msg="Nenhuma compra registrada ainda." icon="🛒"/>:(
              <table style={{width:"100%",borderCollapse:"collapse"}}>
                <thead><tr>
                  <th style={TDSM_TH}>Data</th><th style={TDSM_TH}>Produto</th>
                  <th style={TDSM_TH}>Valor</th><th style={TDSM_TH}>Lucro</th><th style={TDSM_TH}>Situação</th>
                </tr></thead>
                <tbody>{historico.map(p=>(
                  <tr key={p.id}>
                    <td style={TDSM}>{fmtData(p.data)}</td>
                    <td style={TDSM}>{p.time||p.camisa}{p.uniforme?` (${p.uniforme})`:""} · {p.tamanho}</td>
                    <td style={TDSM}>{brl((p.precoVenda||0)*(p.qtd||1))}</td>
                    <td style={{...TDSM,color:lucroPedido(p)>=0?"#16a34a":"#dc2626",fontWeight:700}}>{brl(lucroPedido(p))}</td>
                    <td style={TDSM}><Badge status={p.status}/></td>
                  </tr>
                ))}</tbody>
              </table>
            )}
          </Section>

          <Section title="🕓 Linha do Tempo">
            {timeline.length===0?<Empty msg="Nenhum evento ainda." icon="🕓"/>:(
              <div style={{display:"flex",flexDirection:"column",gap:2}}>
                {timeline.map((e,i)=>(
                  <div key={i} style={{display:"flex",gap:12,padding:"8px 0",
                    borderBottom:i<timeline.length-1?"1px solid #f5f5f5":"none"}}>
                    <div style={{fontSize:12,color:"#9ca3af",width:80,flexShrink:0}}>{fmtData(e.data)}</div>
                    <div style={{fontSize:13,color:"#374151"}}>{e.texto}</div>
                  </div>
                ))}
              </div>
            )}
          </Section>
        </div>

        <div style={{display:"flex",flexDirection:"column",gap:16}}>
          <Section title="💻 Work" action={<Btn onClick={()=>setModalTarefa(true)}>➕</Btn>}>
            {tarefasCliente.length===0?<div style={{fontSize:13,color:"#9ca3af"}}>Nenhuma tarefa ligada a este cliente.</div>:(
              <div style={{display:"flex",flexDirection:"column",gap:8}}>
                {ordenarTarefasPorPrioridade(tarefasCliente).map(t=>(
                  <div key={t.id} onClick={()=>onNavigate&&onNavigate("tarefas")} style={{fontSize:13,
                    padding:"8px 10px",background:"#f9fafb",borderRadius:8,cursor:"pointer",
                    borderLeft:`3px solid ${COR_URGENCIA_WORK[t.urgencia]}`}}>
                    <div style={{fontWeight:600,color:"#111",
                      textDecoration:t.status==="Concluído"?"line-through":"none"}}>{t.titulo}</div>
                    <div style={{fontSize:11,color:"#9ca3af",marginTop:2}}>{t.status} · {t.categoria}</div>
                  </div>
                ))}
              </div>
            )}
          </Section>

          <Section title="🧠 Inteligência">
            <div style={{fontSize:13,color:"#9ca3af"}}>Ainda não há dados suficientes.</div>
          </Section>
        </div>
      </div>

      {modalEdit&&<ModalCliente inicial={cliente} onClose={()=>setModalEdit(false)} onSave={salvarEdit}/>}
      {modalTarefa&&<ModalTarefaCliente cliente={cliente} onClose={()=>setModalTarefa(false)} onSave={criarTarefa}/>}
    </div>
  );
}

function PageCRM({db,setDb,onNavigate}){
  const [selecionado,setSelecionado]=useState(null);
  const [modal,setModal]=useState(false);
  const [busca,setBusca]=useState("");
  const [filtro,setFiltro]=useState("todos");

  const clienteAtual=selecionado?db.clientes.find(c=>c.id===selecionado):null;
  if(clienteAtual){
    return <PageClienteDetalhe cliente={clienteAtual} db={db} setDb={setDb} onNavigate={onNavigate}
      onVoltar={()=>setSelecionado(null)}/>;
  }

  const compras=c=>pedidosDoCliente(c,db.pedidos).length;
  const totalClientes=db.clientes.length;
  const ativos90=db.clientes.filter(c=>situacaoRecenciaCliente(c,db.pedidos)==="Ativo").length;
  const recorrentes=db.clientes.filter(c=>compras(c)>=2).length;
  const novosNoMes=db.clientes.filter(c=>(c.criadoEm||"").startsWith(mesAtual())).length;

  // "Quem preciso chamar hoje" — leads/interessados ainda não convertidos, e
  // clientes que já compraram mas sumiram (candidatos a recompra).
  const chamarHoje=[
    ...db.clientes.filter(c=>c.estagioComercial==="Lead"||c.estagioComercial==="Interessado"),
    ...db.clientes.filter(c=>c.estagioComercial==="Cliente"&&situacaoRecenciaCliente(c,db.pedidos)==="Inativo"),
  ].slice(0,6);

  const FILTROS=[{k:"todos",l:"Todos"},{k:"leads",l:"Leads/Interessados"},{k:"ativos",l:"Ativos"},
    {k:"inativos",l:"Inativos"},{k:"vip",l:"VIP"},{k:"devendo",l:"Devendo"},{k:"recorrentes",l:"Recorrentes"}];

  const filtrados=db.clientes.filter(c=>{
    const s=situacaoRecenciaCliente(c,db.pedidos);
    if(filtro==="leads"&&c.estagioComercial==="Cliente")return false;
    if(filtro==="ativos"&&s!=="Ativo")return false;
    if(filtro==="inativos"&&s!=="Inativo")return false;
    if(filtro==="vip"&&compras(c)<5)return false;
    if(filtro==="devendo"&&!(deveCliente(c,db.pedidos)>0))return false;
    if(filtro==="recorrentes"&&compras(c)<2)return false;
    if(busca.trim()){
      const q=busca.trim().toLowerCase();
      if(!(c.nome||"").toLowerCase().includes(q)&&!(c.telefone||"").includes(busca.trim()))return false;
    }
    return true;
  });

  const salvarNovo=f=>{
    setDb(prev=>{
      const id=(prev.clientes.reduce((m,c)=>Math.max(m,c.id),0)||0)+1;
      const novo={...f,id,criadoEm:hoje(),timeline:[{id:1,data:hoje(),texto:"Cliente cadastrado"}]};
      return{...prev,clientes:[...prev.clientes,novo]};
    });
    setModal(false);
  };

  return(
    <div>
      <div style={{marginBottom:16}}>
        <div style={{fontSize:22,fontWeight:800,color:"#111"}}>CRM</div>
        <div style={{fontSize:13,color:"#9ca3af"}}>Quem é, como chegou, o que comprou, se pagou</div>
      </div>

      <div style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:12,marginBottom:16}}>
        <KPI label="👥 Clientes" value={totalClientes} color="#111"/>
        <KPI label="🟢 Ativos (90 dias)" value={ativos90} color="#16a34a"/>
        <KPI label="⭐ Recorrentes" value={recorrentes} color="#2563eb"/>
        <KPI label="🆕 Novos no mês" value={novosNoMes} color="#d4af37"/>
      </div>

      {chamarHoje.length>0&&(
        <Section title="📞 Quem chamar hoje">
          <table style={{width:"100%",borderCollapse:"collapse"}}>
            <tbody>
              {chamarHoje.map(c=>(
                <HRow key={c.id} onClick={()=>setSelecionado(c.id)}>
                  <td style={{...TDSM,fontWeight:700,color:"#111",width:"30%"}}>{c.nome}</td>
                  <td style={TDSM}>
                    <span style={{fontSize:11,fontWeight:700,color:COR_ESTAGIO_COMERCIAL[c.estagioComercial],
                      background:"#f9fafb",border:`1px solid ${COR_ESTAGIO_COMERCIAL[c.estagioComercial]}55`,
                      borderRadius:20,padding:"2px 9px"}}>{c.estagioComercial}</span>
                  </td>
                  <td style={{...TDSM,color:"#9ca3af"}}>
                    {c.estagioComercial==="Cliente"?"Sem comprar há mais de 90 dias":"Ainda não converteu — fazer follow-up"}
                  </td>
                </HRow>
              ))}
            </tbody>
          </table>
        </Section>
      )}

      <Section action={
        <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
          <Inp value={busca} onChange={e=>setBusca(e.target.value)} placeholder="Nome ou telefone..."
            style={{width:180}}/>
          <Tabs options={FILTROS} value={filtro} onChange={setFiltro}/>
          <Btn onClick={()=>setModal(true)}>➕ Novo Cliente</Btn>
        </div>
      }>
        {filtrados.length===0?<Empty msg="Nenhum cliente encontrado." icon="👥"/>:(
          <table style={{width:"100%",borderCollapse:"collapse"}}>
            <thead><tr>
              <th style={TDSM_TH}>Nome</th><th style={TDSM_TH}>Estágio</th><th style={TDSM_TH}>Origem</th>
              <th style={TDSM_TH}>Última compra</th><th style={TDSM_TH}>Compras</th><th style={TDSM_TH}>Situação</th>
            </tr></thead>
            <tbody>{filtrados.map(c=>{
              const ultima=ultimaCompraCliente(c,db.pedidos);
              const dias=diasDesde(ultima);
              const s=situacaoRecenciaCliente(c,db.pedidos);
              return(
                <HRow key={c.id} onClick={()=>setSelecionado(c.id)}>
                  <td style={{...TDSM,fontWeight:700,color:"#111"}}>{c.nome}</td>
                  <td style={TDSM}>
                    <span style={{fontSize:10.5,fontWeight:700,color:COR_ESTAGIO_COMERCIAL[c.estagioComercial]}}>
                      {c.estagioComercial}</span>
                  </td>
                  <td style={TDSM}>{c.origem}</td>
                  <td style={TDSM}>{dias===null?"—":`${dias} dias`}</td>
                  <td style={TDSM}>{compras(c)}</td>
                  <td style={TDSM}>{s==="Ativo"?"🟢 Ativo":"⚪ Inativo"}</td>
                </HRow>
              );
            })}</tbody>
          </table>
        )}
      </Section>

      {modal&&<ModalCliente onClose={()=>setModal(false)} onSave={salvarNovo}/>}
    </div>
  );
}

// ── ACADEMIA — Sistema de Formação Empresarial ──────────────────
const MEDALHA_CUSTO={"Gratuito":"🥇","Baixo custo":"🥈","Premium":"🥉"};
const COR_CUSTO={"Gratuito":"#16a34a","Baixo custo":"#ca8a04","Premium":"#7c3aed"};

function CardFerramenta({f}){
  return(
    <div style={{background:"#fff",border:"1px solid #e5e7eb",borderRadius:10,padding:"14px 16px"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:6}}>
        <div style={{fontSize:14,fontWeight:800,color:"#111"}}>{f.nome}</div>
        <span style={{fontSize:11,fontWeight:700,color:COR_CUSTO[f.custo],background:"#f9fafb",
          border:`1px solid ${COR_CUSTO[f.custo]}33`,borderRadius:20,padding:"2px 9px",flexShrink:0}}>
          {MEDALHA_CUSTO[f.custo]} {f.custo}
        </span>
      </div>
      {f.funcao&&<div style={{fontSize:12.5,color:"#374151",marginBottom:6}}>{f.funcao}</div>}
      {f.quandoUsar&&<div style={{fontSize:12,color:"#6b7280",marginBottom:4}}><b>Quando usar:</b> {f.quandoUsar}</div>}
      {f.pontosFortes&&<div style={{fontSize:12,color:"#16a34a",marginBottom:4}}><b>Pontos fortes:</b> {f.pontosFortes}</div>}
      {f.limitacoes&&<div style={{fontSize:12,color:"#ca8a04",marginBottom:4}}><b>Limitações:</b> {f.limitacoes}</div>}
      {f.comoAjudaT11&&<div style={{fontSize:12,color:"#5c1c2d",marginBottom:4}}><b>Na T11:</b> {f.comoAjudaT11}</div>}
      {f.casosReais&&<div style={{fontSize:11.5,color:"#9ca3af",fontStyle:"italic"}}>Ex: {f.casosReais}</div>}
    </div>
  );
}

function ModalFerramenta({onClose,onSave}){
  const [f,setF]=useState({nome:"",custo:"Gratuito",funcao:"",quandoUsar:"",pontosFortes:"",
    limitacoes:"",comoAjudaT11:"",casosReais:"",nivel:"Fácil"});
  const s=(k,v)=>setF(p=>({...p,[k]:v}));
  return(
    <Modal title="Nova Ferramenta" onClose={onClose} wide>
      <div style={{display:"flex",flexWrap:"wrap",gap:12}}>
        <Field label="Nome" half><Inp value={f.nome} onChange={e=>s("nome",e.target.value)} autoFocus/></Field>
        <Field label="Custo" half><Sel value={f.custo} onChange={e=>s("custo",e.target.value)}>
          {["Gratuito","Baixo custo","Premium"].map(c=><option key={c}>{c}</option>)}</Sel></Field>
        <Field label="Função"><Inp value={f.funcao} onChange={e=>s("funcao",e.target.value)}/></Field>
        <Field label="Quando usar"><Inp value={f.quandoUsar} onChange={e=>s("quandoUsar",e.target.value)}/></Field>
        <Field label="Pontos fortes"><Inp value={f.pontosFortes} onChange={e=>s("pontosFortes",e.target.value)}/></Field>
        <Field label="Limitações"><Inp value={f.limitacoes} onChange={e=>s("limitacoes",e.target.value)}/></Field>
        <Field label="Como ajuda a T11"><Inp value={f.comoAjudaT11} onChange={e=>s("comoAjudaT11",e.target.value)}/></Field>
        <Field label="Caso real de uso"><Inp value={f.casosReais} onChange={e=>s("casosReais",e.target.value)}/></Field>
      </div>
      <MBtns onClose={onClose} onSave={()=>{if(!f.nome.trim())return alert("Informe o nome.");onSave(f);}}/>
    </Modal>
  );
}

function LinhaAula({aula,onToggle,onSalvarDetalhes}){
  const [aberta,setAberta]=useState(false);
  const [resumo,setResumo]=useState(aula.resumo);
  const [obs,setObs]=useState(aula.observacoes);
  return(
    <div style={{border:"1px solid #e5e7eb",borderRadius:9,background:aula.concluida?"#fafafa":"#fff"}}>
      <div style={{display:"flex",alignItems:"center",gap:10,padding:"10px 12px"}}>
        <button onClick={()=>onToggle(aula.id)} style={{width:20,height:20,borderRadius:6,
          border:`2px solid ${aula.concluida?"#16a34a":"#d1d5db"}`,background:aula.concluida?"#16a34a":"none",
          cursor:"pointer",flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center",
          color:"#fff",fontSize:11}}>{aula.concluida?"✓":""}</button>
        <div onClick={()=>setAberta(a=>!a)} style={{flex:1,cursor:"pointer",fontSize:13.5,fontWeight:600,
          color:"#111",textDecoration:aula.concluida?"line-through":"none"}}>{aula.titulo}</div>
        <span style={{fontSize:11,color:"#9ca3af",flexShrink:0}}>+{aula.xp} XP</span>
      </div>
      {aberta&&(
        <div style={{padding:"0 12px 12px 42px",display:"flex",flexDirection:"column",gap:8}}>
          <div>
            <div style={{fontSize:10.5,color:"#9ca3af",marginBottom:3,textTransform:"uppercase"}}>Resumo</div>
            <textarea value={resumo} onChange={e=>setResumo(e.target.value)}
              onBlur={()=>onSalvarDetalhes(aula.id,{resumo})}
              placeholder="O que você aprendeu?" rows={2}
              style={{...INP,fontFamily:"inherit",resize:"vertical"}}/>
          </div>
          <div>
            <div style={{fontSize:10.5,color:"#9ca3af",marginBottom:3,textTransform:"uppercase"}}>Observações</div>
            <textarea value={obs} onChange={e=>setObs(e.target.value)}
              onBlur={()=>onSalvarDetalhes(aula.id,{observacoes:obs})}
              placeholder="Anotações livres" rows={2}
              style={{...INP,fontFamily:"inherit",resize:"vertical"}}/>
          </div>
        </div>
      )}
    </div>
  );
}

function PageModuloAcademia({modulo,db,setDb,onVoltar,onNavigate}){
  const [aba,setAba]=useState("conteudo");
  const [modalFerramenta,setModalFerramenta]=useState(false);
  const [novaAplicacao,setNovaAplicacao]=useState("");
  const [novoBib,setNovoBib]=useState({titulo:"",tipo:"Link",url:"",nota:""});

  const atualizarModulo=patch=>setDb(prev=>({...prev,academia:{...prev.academia,
    modulos:prev.academia.modulos.map(m=>m.id===modulo.id?{...m,...patch}:m)}}));

  const toggleAula=aulaId=>{
    const aula=modulo.aulas.find(a=>a.id===aulaId);
    const concluida=!aula.concluida;
    const aulas=modulo.aulas.map(a=>a.id===aulaId?{...a,concluida}:a);
    setDb(prev=>{
      let academia={...prev.academia,modulos:prev.academia.modulos.map(m=>m.id===modulo.id?{...m,aulas}:m)};
      const delta=concluida?1:-1;
      academia.xp=Math.max(0,academia.xp+delta*(aula.xp||50));
      academia.tempoTotalMin=Math.max(0,academia.tempoTotalMin+delta*(aula.tempoEstimadoMin||15));
      if(concluida)academia=registrarEstudoAcademia(academia);
      return{...prev,academia};
    });
  };
  const salvarDetalhesAula=(aulaId,patch)=>atualizarModulo({aulas:modulo.aulas.map(a=>a.id===aulaId?{...a,...patch}:a)});

  const addFerramenta=f=>{atualizarModulo({ferramentas:[...modulo.ferramentas,{...f,id:Date.now()}]});setModalFerramenta(false);};

  const addAplicacao=()=>{
    if(!novaAplicacao.trim())return;
    atualizarModulo({aplicacoes:[...modulo.aplicacoes,{id:Date.now(),texto:novaAplicacao.trim(),data:hoje(),enviadaParaWork:false}]});
    setNovaAplicacao("");
  };
  const enviarParaWork=aplicacao=>{
    setDb(prev=>{
      const id=prev.nextId+1;
      const categoria=CATEGORIAS_WORK.includes(modulo.nome)?modulo.nome:"Estratégia";
      const tarefa={id,titulo:`Aplicar: ${aplicacao.texto}`,descricao:`Vindo da Academia — módulo ${modulo.nome}`,
        categoria,urgencia:"Média",prazo:hoje(),status:"Pendente",responsavel:"",recorrencia:"Nenhuma",
        origemAcademia:true};
      const modulos=prev.academia.modulos.map(m=>m.id!==modulo.id?m:{...m,
        aplicacoes:m.aplicacoes.map(a=>a.id===aplicacao.id?{...a,enviadaParaWork:true}:a)});
      return{...prev,nextId:id,tarefas:[...prev.tarefas,tarefa],academia:{...prev.academia,modulos}};
    });
  };

  const addBiblioteca=()=>{
    if(!novoBib.titulo.trim())return alert("Informe um título.");
    atualizarModulo({biblioteca:[...modulo.biblioteca,{...novoBib,id:Date.now(),data:hoje()}]});
    setNovoBib({titulo:"",tipo:"Link",url:"",nota:""});
  };
  const delBiblioteca=id=>atualizarModulo({biblioteca:modulo.biblioteca.filter(b=>b.id!==id)});

  const total=modulo.aulas.length;
  const feitas=modulo.aulas.filter(a=>a.concluida).length;
  const prog=total>0?Math.round((feitas/total)*100):0;

  const ABAS=[{k:"conteudo",l:`Conteúdo (${total})`},{k:"ferramentas",l:`Ferramentas (${modulo.ferramentas.length})`},
    {k:"aplicacao",l:`Aplicação (${modulo.aplicacoes.length})`},{k:"biblioteca",l:`Biblioteca (${modulo.biblioteca.length})`}];

  return(
    <div>
      <button onClick={onVoltar} style={{background:"none",border:"none",color:"#6b7280",
        fontSize:13,cursor:"pointer",padding:0,marginBottom:12,display:"flex",alignItems:"center",gap:4}}>
        ← Voltar para a Trilha
      </button>

      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16}}>
        <div>
          <div style={{fontSize:20,fontWeight:800,color:"#111"}}>{modulo.nome}</div>
          <div style={{fontSize:12,color:"#9ca3af",marginTop:2}}>{feitas}/{total} aulas concluídas</div>
        </div>
        <div style={{width:140}}>
          <div style={{height:6,background:"#f3f4f6",borderRadius:4,overflow:"hidden"}}>
            <div style={{width:`${prog}%`,height:"100%",background:"#5c1c2d"}}/>
          </div>
        </div>
      </div>

      <div style={{marginBottom:16}}><Tabs options={ABAS} value={aba} onChange={setAba}/></div>

      {aba==="conteudo"&&(
        total===0?<Empty msg="Nenhuma aula cadastrada ainda." icon="🎓"/>:(
          <div style={{display:"flex",flexDirection:"column",gap:8}}>
            {modulo.aulas.map(a=><LinhaAula key={a.id} aula={a} onToggle={toggleAula} onSalvarDetalhes={salvarDetalhesAula}/>)}
          </div>
        )
      )}

      {aba==="ferramentas"&&(
        <div>
          <div style={{display:"flex",justifyContent:"flex-end",marginBottom:12}}>
            <Btn onClick={()=>setModalFerramenta(true)}>+ Ferramenta</Btn>
          </div>
          {modulo.ferramentas.length===0?<Empty msg="Nenhuma ferramenta recomendada ainda." icon="🛠️"/>:(
            <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:12}}>
              {modulo.ferramentas.map(f=><CardFerramenta key={f.id} f={f}/>)}
            </div>
          )}
        </div>
      )}

      {aba==="aplicacao"&&(
        <div>
          <div style={{display:"flex",gap:8,marginBottom:14}}>
            <Inp value={novaAplicacao} onChange={e=>setNovaAplicacao(e.target.value)}
              onKeyDown={e=>{if(e.key==="Enter")addAplicacao();}}
              placeholder='Ex: "Atualizar identidade visual da T11"'/>
            <Btn onClick={addAplicacao}>+ Aplicação</Btn>
          </div>
          {modulo.aplicacoes.length===0?<Empty msg="Nenhuma aplicação registrada ainda." icon="⚡"/>:(
            <div style={{display:"flex",flexDirection:"column",gap:8}}>
              {modulo.aplicacoes.map(ap=>(
                <div key={ap.id} style={{display:"flex",alignItems:"center",gap:10,padding:"10px 12px",
                  border:"1px solid #e5e7eb",borderRadius:9,background:"#fff"}}>
                  <div style={{flex:1}}>
                    <div style={{fontSize:13.5,color:"#111",fontWeight:600}}>{ap.texto}</div>
                    <div style={{fontSize:11,color:"#9ca3af",marginTop:2}}>{fmtData(ap.data)}</div>
                  </div>
                  {ap.enviadaParaWork?(
                    <span style={{fontSize:11,color:"#16a34a",fontWeight:700,flexShrink:0}}>✓ No Work</span>
                  ):(
                    <button onClick={()=>enviarParaWork(ap)} style={{background:"#f9fafb",
                      border:"1px solid #e5e7eb",borderRadius:6,padding:"5px 10px",fontSize:11.5,
                      fontWeight:700,color:"#5c1c2d",cursor:"pointer",flexShrink:0}}>➕ Enviar pro Work</button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {aba==="biblioteca"&&(
        <div>
          <div style={{display:"flex",gap:8,marginBottom:14,flexWrap:"wrap"}}>
            <Inp value={novoBib.titulo} onChange={e=>setNovoBib(p=>({...p,titulo:e.target.value}))}
              placeholder="Título do material" style={{flex:1,minWidth:160}}/>
            <div style={{width:130}}>
              <Sel value={novoBib.tipo} onChange={e=>setNovoBib(p=>({...p,tipo:e.target.value}))}>
                {["Link","PDF","Documento","Template","Anotação"].map(t=><option key={t}>{t}</option>)}
              </Sel>
            </div>
            <Inp value={novoBib.url} onChange={e=>setNovoBib(p=>({...p,url:e.target.value}))}
              placeholder="Link/URL (opcional)" style={{width:200}}/>
            <Btn onClick={addBiblioteca}>+ Adicionar</Btn>
          </div>
          {modulo.biblioteca.length===0?<Empty msg="Nada guardado ainda." icon="📚"/>:(
            <div style={{display:"flex",flexDirection:"column",gap:6}}>
              {modulo.biblioteca.map(b=>(
                <div key={b.id} style={{display:"flex",alignItems:"center",gap:10,padding:"9px 12px",
                  border:"1px solid #e5e7eb",borderRadius:9,background:"#fff"}}>
                  <span style={{fontSize:11,fontWeight:700,color:"#5c1c2d",background:"#faf5f6",
                    borderRadius:6,padding:"2px 8px",flexShrink:0}}>{b.tipo}</span>
                  <div style={{flex:1,minWidth:0}}>
                    {b.url?<a href={b.url} target="_blank" rel="noreferrer" style={{fontSize:13,color:"#111",
                      fontWeight:600,textDecoration:"none"}}>{b.titulo}</a>:
                      <span style={{fontSize:13,color:"#111",fontWeight:600}}>{b.titulo}</span>}
                  </div>
                  <Btn v="danger" onClick={()=>delBiblioteca(b.id)}>✕</Btn>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {modalFerramenta&&<ModalFerramenta onClose={()=>setModalFerramenta(false)} onSave={addFerramenta}/>}
    </div>
  );
}

function CardModuloAcademia({modulo,onOpen}){
  const total=modulo.aulas.length;
  const feitas=modulo.aulas.filter(a=>a.concluida).length;
  const prog=total>0?Math.round((feitas/total)*100):0;
  const concluido=total>0&&feitas===total;
  return(
    <div onClick={onOpen} style={{background:"#fff",border:`1px solid ${concluido?"#16a34a55":"#e5e7eb"}`,
      borderRadius:10,padding:"14px 16px",cursor:"pointer",transition:"all 0.15s"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6}}>
        <span style={{fontSize:13.5,fontWeight:700,color:"#111"}}>{modulo.nome}</span>
        {concluido&&<span style={{fontSize:11,color:"#16a34a",fontWeight:700}}>✓</span>}
      </div>
      <div style={{fontSize:11,color:"#9ca3af",marginBottom:8}}>{feitas}/{total} aulas · {modulo.ferramentas.length} ferramentas</div>
      <div style={{height:5,background:"#f3f4f6",borderRadius:4,overflow:"hidden"}}>
        <div style={{width:`${prog}%`,height:"100%",background:concluido?"#16a34a":"#5c1c2d"}}/>
      </div>
    </div>
  );
}

function PageAcademia({db,setDb}){
  const [moduloId,setModuloId]=useState(null);
  const moduloAtual=moduloId?db.academia.modulos.find(m=>m.id===moduloId):null;
  if(moduloAtual){
    return <PageModuloAcademia modulo={moduloAtual} db={db} setDb={setDb} onVoltar={()=>setModuloId(null)}/>;
  }

  const {xp,diasConsecutivos,tempoTotalMin}=db.academia;
  const nivel=calcularNivelAcademia(xp);
  const modulosConcluidos=db.academia.modulos.filter(m=>m.aulas.length>0&&m.aulas.every(a=>a.concluida)).length;
  const aplicacoesRealizadas=db.academia.modulos.reduce((a,m)=>a+m.aplicacoes.length,0);
  const horas=Math.floor(tempoTotalMin/60),mins=tempoTotalMin%60;

  return(
    <div>
      <div style={{marginBottom:16}}>
        <div style={{fontSize:22,fontWeight:800,color:"#111"}}>🎓 Academia</div>
        <div style={{fontSize:13,color:"#9ca3af"}}>Aprender → Aplicar → Medir → Melhorar → Documentar → Evoluir</div>
      </div>

      <div style={{background:"#0d0d0d",borderRadius:12,padding:"18px 22px",marginBottom:16}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
          <div>
            <div style={{fontSize:11,color:"#a8a5b3",textTransform:"uppercase",letterSpacing:"0.4px"}}>Nível do Empresário</div>
            <div style={{fontSize:18,fontWeight:800,color:"#d4af37"}}>{nivel.titulo}</div>
          </div>
          <div style={{textAlign:"right"}}>
            <div style={{fontSize:11,color:"#a8a5b3"}}>{xp} XP {nivel.proximoMin?`/ ${nivel.proximoMin}`:"(nível máximo)"}</div>
          </div>
        </div>
        <div style={{height:7,background:"#2c2838",borderRadius:4,overflow:"hidden",marginBottom:16}}>
          <div style={{width:`${nivel.progresso}%`,height:"100%",background:"#d4af37"}}/>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:10}}>
          {[["🔥 Sequência",`${diasConsecutivos} dia${diasConsecutivos===1?"":"s"}`],
            ["⏱️ Tempo estudado",`${horas}h${mins.toString().padStart(2,"0")}`],
            ["✅ Módulos concluídos",`${modulosConcluidos}/${db.academia.modulos.length}`],
            ["⚡ Aplicações",aplicacoesRealizadas]].map(([lbl,val])=>(
            <div key={lbl} style={{background:"#1a1416",borderRadius:8,padding:"8px 10px"}}>
              <div style={{fontSize:10,color:"#a8a5b3",marginBottom:2}}>{lbl}</div>
              <div style={{fontSize:15,fontWeight:700,color:"#fff"}}>{val}</div>
            </div>
          ))}
        </div>
      </div>

      <div style={{fontSize:12,fontWeight:800,color:"#6b7280",textTransform:"uppercase",
        letterSpacing:"0.5px",marginBottom:10}}>Trilha de Evolução</div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(220px,1fr))",gap:12}}>
        {db.academia.modulos.map(m=><CardModuloAcademia key={m.id} modulo={m} onOpen={()=>setModuloId(m.id)}/>)}
      </div>
    </div>
  );
}

// ── ÍCONES (SVG inline, sem dependências) ──────────────────────
function Ico({path,size=18,color="currentColor",strokeW=2}){
  return(
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color}
      strokeWidth={strokeW} strokeLinecap="round" strokeLinejoin="round">
      {path}
    </svg>
  );
}
const ICONS = {
  dashboard:<><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></>,
  estoque:<><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></>,
  pedidos:<><circle cx="9" cy="21" r="1.5"/><circle cx="19" cy="21" r="1.5"/><path d="M2 3h2l2.4 12.4a2 2 0 002 1.6h9.2a2 2 0 002-1.6L22 7H6"/></>,
  gestao:<><rect x="3" y="3" width="6" height="6" rx="1.2"/><rect x="15" y="3" width="6" height="6" rx="1.2"/><rect x="3" y="15" width="6" height="6" rx="1.2"/><rect x="15" y="15" width="6" height="6" rx="1.2"/></>,
  custo:<><path d="M12 1v22"/><path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/></>,
  caixa:<><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v16"/></>,
  tarefas:<><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 11l2 2 4-4"/></>,
  fornecedor:<><path d="M3 9l9-6 9 6"/><path d="M4 10v9h16v-9"/><path d="M9 19v-5h6v5"/></>,
  search:<><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></>,
  refresh:<><path d="M21 12a9 9 0 10-2.6 6.3"/><path d="M21 5v7h-7"/></>,
  bell:<><path d="M6 8a6 6 0 1112 0c0 4 1.5 5.5 1.5 6.5H4.5C4.5 13.5 6 12 6 8z"/><path d="M9.5 18a2.5 2.5 0 005 0"/></>,
  logout:<><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></>,
  user:<><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></>,
  moon:<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>,
};

const MENU_EMOJI = {
  dashboard:"📊",
  central_work:"🧭",
  estoque:"📦",
  pedidos:"🛒",
  crm:"👥",
  gestao:"📋",
  custo:"💰",
  caixa:"🏦",
  tarefas:"💻",
  fornecedor:"🚚",
  ecossistema:"🚀",
  academia:"🎓",
  backup:"💾",
};

function MenuIco({k}){
  return <span style={{fontSize:16,lineHeight:1,width:18,display:"inline-flex",
    justifyContent:"center"}}>{MENU_EMOJI[k]||"•"}</span>;
}

// ── LAYOUT (Sidebar + Topbar) ──────────────────────────────────
const MENU_PRINCIPAL=[
  {k:"hoje",l:"Hoje",ico:"central_work"},
  {k:"pedidos",l:"Pedidos e Lotes",ico:"pedidos"},
  {k:"crm",l:"Clientes",ico:"crm"},
  {k:"captacao",l:"Captação",ico:"ecossistema"},
  {k:"estoque",l:"Estoque",ico:"estoque"},
  {k:"custo",l:"Financeiro",ico:"custo"},
];
const MENU_MAIS=[
  {k:"dashboard",l:"Dashboard",ico:"dashboard"},
  {k:"central_work",l:"Central",ico:"central_work"},
  {k:"tarefas",l:"Work",ico:"tarefas"},
];

function MenuItem({item,active,onClick,escuro}){
  const [h,setH]=useState(false);
  const corAtivo = "#5c1c2d"; // bordô discreto, cor de marca do menu
  // A barra lateral é sempre escura (identidade fixa do app), então o texto/hover
  // do menu seguem sempre o estilo "escuro", não o tema claro/escuro do conteúdo.
  const bg = active ? corAtivo : (h ? "rgba(255,255,255,0.08)" : "transparent");
  const txt = active ? "#fff" : "#c4c1cc";
  return(
    <div onClick={onClick} onMouseEnter={()=>setH(true)} onMouseLeave={()=>setH(false)}
      style={{display:"flex",alignItems:"center",gap:9,padding:"6px 12px",cursor:"pointer",
        borderRadius:8,margin:"1px 8px",background:bg,transition:"all 0.15s"}}>
      <MenuIco k={item.ico} active={active}/>
      <span style={{fontSize:12.5,fontWeight:active?700:500,color:txt,whiteSpace:"nowrap",
        overflow:"hidden",textOverflow:"ellipsis"}}>{item.l}</span>
    </div>
  );
}

function MenuLabel({children}){
  return<div style={{fontSize:9.5,fontWeight:800,color:"#6b6877",textTransform:"uppercase",
    letterSpacing:"0.6px",padding:"7px 14px 3px"}}>{children}</div>;
}

function Sidebar({page,setPage,onLogout,open,onCloseMobile,escuro,setEscuro}){
  const ir=k=>{setPage(k);onCloseMobile&&onCloseMobile();};
  const [hDark,setHDark]=useState(false);
  // A barra lateral é sempre escura — identidade fixa do app, não depende do
  // Modo Escuro (que afeta só o conteúdo da direita).
  return(
    <div className="t11-lado" style={{width:172,minWidth:172,background:"#0d0d0d",borderRight:"1px solid #262123",
      display:"flex",flexDirection:"column",height:"100vh",flexShrink:0,overflowY:"auto"}}>
      <div style={{padding:"12px 12px 10px",borderBottom:"1px solid #262123"}}>
        <div style={{display:"flex",alignItems:"center",gap:8}}>
          <div style={{lineHeight:1.2,display:"flex",flexDirection:"column",justifyContent:"center",minWidth:0}}>
            <img src={logoT11} alt="T11 Sports" style={{background:"#fff",borderRadius:8,padding:4,height:40,width:"auto",objectFit:"contain",display:"block"}}/>
          </div>
        </div>
      </div>
      <div style={{flex:1,padding:"4px 0"}}>
        <MenuLabel>Principal</MenuLabel>
        {MENU_PRINCIPAL.map(it=><MenuItem key={it.k} item={it} active={page===it.k||(it.k==="custo"&&page==="caixa")} onClick={()=>ir(it.k)}/>)}
        <MenuLabel>Mais</MenuLabel>
        {MENU_MAIS.map(it=><MenuItem key={it.k} item={it} active={page===it.k} onClick={()=>ir(it.k)}/>)}
        <MenuLabel>Sistema</MenuLabel>
        <MenuItem item={{k:"backup",l:"Configurações",ico:"backup"}} active={page==="backup"} onClick={()=>ir("backup")}/>
        <div onClick={()=>setEscuro(e=>!e)} onMouseEnter={()=>setHDark(true)} onMouseLeave={()=>setHDark(false)}
          style={{display:"flex",alignItems:"center",gap:9,padding:"6px 12px",cursor:"pointer",
            borderRadius:8,margin:"1px 8px",
            background:hDark?"rgba(255,255,255,0.08)":"transparent",transition:"all 0.15s"}}>
          <span style={{fontSize:15,width:16,display:"inline-flex",justifyContent:"center"}}>🌙</span>
          <span style={{fontSize:12.5,fontWeight:500,color:"#c4c1cc",flex:1}}>Modo Escuro</span>
          <div style={{width:30,height:16,borderRadius:10,background:escuro?"#5c1c2d":"#3a3744",
            position:"relative",transition:"all 0.2s",flexShrink:0}}>
            <div style={{width:12,height:12,borderRadius:"50%",background:"#fff",position:"absolute",
              top:2,left:escuro?16:2,transition:"all 0.2s",boxShadow:"0 1px 3px rgba(0,0,0,0.3)"}}/>
          </div>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:9,padding:"6px 12px",margin:"1px 8px 4px"}}>
          <div style={{width:22,height:22,borderRadius:"50%",background:"#5c1c2d",color:"#fff",
            display:"flex",alignItems:"center",justifyContent:"center",fontWeight:800,fontSize:10.5,
            flexShrink:0}}>F</div>
          <div style={{flex:1,minWidth:0}}>
            <div style={{fontSize:12,fontWeight:700,color:"#fff",whiteSpace:"nowrap",
              overflow:"hidden",textOverflow:"ellipsis"}}>Fabrício</div>
            <div style={{fontSize:9.5,color:"#8a8794"}}>Administrador</div>
          </div>
          <button onClick={onLogout} title="Sair"
            style={{border:"none",background:"none",cursor:"pointer",padding:4,borderRadius:6,
              display:"flex",color:"#8a8794",flexShrink:0}}>
            <Ico path={ICONS.logout} size={15}/>
          </button>
        </div>
      </div>
    </div>
  );
}

const PAGE_TITLES={
  hoje:"Hoje", captacao:"Captação", dashboard:"Dashboard", central_work:"Central", estoque:"Estoque", pedidos:"Pedidos", crm:"Clientes",
  custo:"Financeiro", caixa:"Financeiro", tarefas:"Work", fornecedor:"Fornecedores", ecossistema:"Ecossistema",
  academia:"Academia", backup:"Configurações",
};

function Topbar({page,busca,setBusca,onRefresh,escuro}){
  const [girando,setGirando]=useState(false);
  const refresh=()=>{setGirando(true);onRefresh&&onRefresh();setTimeout(()=>setGirando(false),500);};
  return(
    <div className="t11-topo" style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:16,
      padding:"16px 22px",borderBottom:escuro?"1px solid #24242e":"1px solid #e5e7eb",
      background:escuro?"#13131a":"#fff",position:"sticky",top:0,zIndex:50}}>
      <div style={{display:"flex",alignItems:"center",gap:10,minWidth:0}}>
        <div style={{width:4,height:20,background:"#5c1c2d",borderRadius:2}}/>
        <span style={{fontSize:17,fontWeight:800,color:escuro?"#fff":"#111",whiteSpace:"nowrap"}}>{PAGE_TITLES[page]||""}</span>
      </div>
      <div style={{display:"flex",alignItems:"center",gap:10,flex:1,justifyContent:"flex-end"}}>
        <div style={{position:"relative",width:240,maxWidth:"40vw"}}>
          <div style={{position:"absolute",left:11,top:0,bottom:0,display:"flex",alignItems:"center",color:"#9ca3af"}}>
            <Ico path={ICONS.search} size={15}/>
          </div>
          <input value={busca} onChange={e=>setBusca(e.target.value)} placeholder="Buscar pedidos, produtos..."
            style={{...INP,paddingLeft:34,fontSize:12.5,
              background:escuro?"#1c1c26":"#fff",borderColor:escuro?"#2e2e3a":"#d1d5db",
              color:escuro?"#e5e7eb":"#111"}}/>
        </div>
        <button onClick={refresh} title="Atualizar"
          style={{display:"flex",alignItems:"center",gap:6,padding:"8px 12px",borderRadius:8,
            border:escuro?"1px solid #2e2e3a":"1px solid #d1d5db",background:escuro?"#1c1c26":"#fff",
            cursor:"pointer",fontSize:12,fontWeight:700,
            color:escuro?"#cbd5e1":"#374151",whiteSpace:"nowrap"}}>
          <span style={{display:"flex",transition:"transform 0.5s",transform:girando?"rotate(360deg)":"none"}}>
            <Ico path={ICONS.refresh} size={15}/>
          </span>
          Atualizar
        </button>
        <div style={{display:"flex",alignItems:"center",gap:7,padding:"6px 10px 6px 8px",
          borderRadius:20,background:escuro?"#1c1c26":"#f9fafb",border:escuro?"1px solid #2e2e3a":"1px solid #e5e7eb"}}>
          <span style={{width:8,height:8,borderRadius:"50%",background:"#16a34a"}}/>
          <span style={{fontSize:12,fontWeight:700,color:escuro?"#cbd5e1":"#374151"}}>Fabrício</span>
        </div>
      </div>
    </div>
  );
}

// ── BUSCA GLOBAL (filtra produtos/pedidos pelo termo do topo) ──
function useBuscaGlobal(db,busca){
  return useMemo(()=>{
    if(!db||!busca||!busca.trim())return null;
    const t=busca.toLowerCase();
    const produtos=db.produtos.filter(p=>(p.time||p.nome||"").toLowerCase().includes(t)||(p.cor||"").toLowerCase().includes(t));
    const pedidos=db.pedidos.filter(p=>(p.cliente||"").toLowerCase().includes(t)||(p.time||p.camisa||"").toLowerCase().includes(t));
    return{produtos,pedidos};
  },[db,busca]);
}

function BuscaResultados({resultado,onClose}){
  if(!resultado)return null;
  const total=resultado.produtos.length+resultado.pedidos.length;
  return(
    <div style={{margin:"0 28px 16px"}}>
      <Alert type="info">
        🔎 <strong>{total}</strong> resultado{total!==1?"s":""} encontrado{total!==1?"s":""}
        {total>0&&<span> — {resultado.produtos.length} produto(s), {resultado.pedidos.length} pedido(s)</span>}
        <button onClick={onClose} style={{marginLeft:"auto",border:"none",background:"none",
          cursor:"pointer",fontWeight:700,color:"#2563eb",fontSize:12}}>Limpar busca</button>
      </Alert>
    </div>
  );
}

// ── APP PRINCIPAL ────────────────────────────────────────────
export default function App(){
  const [logado,setLogado]=useState(()=>{try{return temSenha()&&localStorage.getItem("t11_logado")==="1";}catch(_){return false;}});
  const [inicio]=useState(loadDB);
  const [db,setDb]=useState(inicio.db);
  const [falhaGravacao,setFalhaGravacao]=useState(false);
  const [page,setPage]=useState("hoje");
  const [statusFiltroPedidos,setStatusFiltroPedidos]=useState(null);
  const [mesFiltroPedidos,setMesFiltroPedidos]=useState(null);

  const navegarPara=(novaPagina,status,mes)=>{
    setStatusFiltroPedidos(status||null);
    setMesFiltroPedidos(mes||null);
    setPage(novaPagina);
  };
  const [busca,setBusca]=useState("");
  const [modalPedido,setModalPedido]=useState(null);
  const [modalProduto,setModalProduto]=useState(null);
  const [escuro,setEscuro]=useState(()=>{try{return localStorage.getItem("t11_escuro")==="1";}catch(_){return false;}});

  useEffect(()=>{try{localStorage.setItem("t11_escuro",escuro?"1":"0");}catch(_){}},[escuro]);

  useEffect(()=>{if(db)setFalhaGravacao(!salvar(localStorage,db));},[db]);
  // Outra aba gravou: recarrega, para uma aba não apagar o que a outra fez.
  useEffect(()=>{
    const h=e=>{if(e.key===DB_KEY){const novo=loadDB().db;if(novo)setDb(novo);}};
    window.addEventListener("storage",h);return()=>window.removeEventListener("storage",h);
  },[]);

  // Motor de missões automáticas: outros módulos (Pedidos, Estoque, CRM) geram
  // tarefas no Work sozinhos quando algo relevante acontece. Cada regra só
  // dispara uma vez por evento (checagem por origemKey dentro de setDb, contra
  // o estado mais atual — nunca duplica).
  useEffect(()=>{
    if(!db)return;
    const propostas=gerarMissoesAutomaticas(db);
    if(propostas.length===0)return;
    setDb(prev=>{
      const faltantes=propostas.filter(p=>!prev.tarefas.some(t=>t.origemKey===p.origemKey));
      if(faltantes.length===0)return prev;
      let id=prev.nextId;
      const comId=faltantes.map(t=>({...t,id:++id}));
      return{...prev,nextId:id,tarefas:[...prev.tarefas,...comId]};
    });
  },[db]);

  // Garante que a página ocupe 100% da tela e role corretamente,
  // sem precisar editar o index.html/CSS global do projeto.
  useEffect(()=>{
    const id="t11-global-reset";
    if(document.getElementById(id))return;
    const style=document.createElement("style");
    style.id=id;
    style.textContent=`
      html,body{margin:0;padding:0;height:100%;width:100%;overflow:hidden;text-align:left;}
      #root,#app,body>div:first-child{height:100%;width:100%;text-align:left;}
      *{box-sizing:border-box;}
      @media(max-width:760px){
        .t11-app{flex-direction:column-reverse;height:100dvh!important}
        .t11-lado{width:100%!important;height:auto!important;overflow-x:auto!important;flex-direction:row!important}
        .t11-lado>div:first-child{display:none}
        .t11-lado>div{display:flex;flex:none!important;padding:2px!important;align-items:center}
        .t11-lado>div>div{white-space:nowrap}
        .t11-app [style*="repeat("]{grid-template-columns:repeat(2,minmax(0,1fr))!important}
        .t11-app table{display:block;overflow-x:auto}
        input,select,textarea{font-size:16px!important}
        .t11-topo{flex-wrap:wrap;padding:10px 12px!important;gap:8px!important}
        .t11-topo>div:last-child>div:not(:first-child){display:none}
        .t11-lado button,.t11-lado [title="Sair"]{flex:none}
      }
    `;
    document.head.appendChild(style);
  },[]);

  const resultadoBusca=useBuscaGlobal(db,busca);

  const login=()=>{try{localStorage.setItem("t11_logado","1");}catch(_){}setLogado(true);};
  const logout=()=>{if(!window.confirm("Deseja sair?"))return;try{localStorage.removeItem("t11_logado");}catch(_){}setLogado(false);};

  if(!db)return <TelaErroDados erro={inicio.erro}/>;
  if(!logado)return <TelaAcesso onEntrar={login} logo={logoT11}/>;

  const addPedido=()=>setModalPedido({modo:"novo"});
  const editPedido=p=>setModalPedido({modo:"editar",item:p});
  const delPedido=id=>{if(!window.confirm("Excluir pedido?"))return;setDb(prev=>({...prev,produtos:ajustarEstoque(prev.produtos,prev.pedidos.find(p=>p.id===id),null),pedidos:prev.pedidos.filter(p=>p.id!==id)}));};
  const salvarPedido=f=>{
    const modoNovo=modalPedido?.modo!=="editar";
    setDb(prev=>{
      if(!modoNovo){
        const antes=prev.pedidos.find(p=>p.id===f.id);
        const n=aoSalvar(antes,f);
        return{...prev,produtos:ajustarEstoque(prev.produtos,antes,n),pedidos:prev.pedidos.map(p=>p.id===f.id?n:p)};
      }
      const id=prev.nextId+1;
      const produtos=ajustarEstoque(prev.produtos,null,f);
      const dono=prev.clientes.find(c=>clienteCorrespondePedido(c,f));
      return{...prev,nextId:id,pedidos:[...prev.pedidos,{...aoSalvar(null,f),id,clienteId:dono?.id}],produtos};
    });
    // CRM: pedido novo pra um cliente que ainda não existe lá → oferece cadastrar
    // com o que já foi digitado agora, sem pedir pra digitar tudo de novo.
    if(modoNovo&&f.cliente&&!isEstoque(f)){
      const existe=db.clientes.some(c=>clienteCorrespondePedido(c,f));
      if(!existe&&window.confirm(`Cliente "${f.cliente}" ainda não está no CRM. Deseja cadastrar agora?`)){
        setDb(prev=>{
          const id=(prev.clientes.reduce((m,c)=>Math.max(m,c.id),0)||0)+1;
          const novo={id,nome:f.cliente,telefone:f.telefone||"",cidade:"",instagram:"",observacoes:"",
            origem:ORIGENS_CLIENTE.find(o=>o.toLowerCase()===(f.captacao||"").trim().toLowerCase())||"Outro",status:"Ativo",creditoLimite:0,valorEmAberto:0,situacaoPagamento:"Neutro",
            estagioComercial:"Cliente",
            criadoEm:hoje(),timeline:[{id:1,data:hoje(),texto:"Cliente cadastrado a partir de um pedido"}]};
          return{...prev,clientes:[...prev.clientes,novo],pedidos:prev.pedidos.map(p=>!p.clienteId&&clienteCorrespondePedido(novo,p)?{...p,clienteId:id}:p)};
        });
      }
    }
    setModalPedido(null);
  };
  const updateMeta=m=>setDb(prev=>({...prev,meta:{...m,manual:true}}));

  const addProduto=()=>setModalProduto({modo:"novo"});
  const editProduto=p=>setModalProduto({modo:"editar",item:p});
  const delProduto=id=>{if(!window.confirm("Excluir produto?"))return;setDb(prev=>({...prev,produtos:prev.produtos.filter(p=>p.id!==id)}));};
  const salvarProduto=f=>{
    setDb(prev=>{
      if(modalProduto?.modo==="editar")return{...prev,produtos:prev.produtos.map(p=>p.id===f.id?f:p)};
      const id=prev.nextId+1;return{...prev,nextId:id,produtos:[...prev.produtos,{...f,id}]};
    });
    setModalProduto(null);
  };

  const abasFinanceiro=<div style={{display:"flex",gap:8,marginBottom:14}}>
    {[["custo","Custo e lucro"],["caixa","Caixa"]].map(([k,l])=><Btn key={k} v={page===k?"primary":"sec"} onClick={()=>setPage(k)}>{l}</Btn>)}
  </div>;
  const renderPage=()=>{
    switch(page){
      case "hoje": return <PageHoje db={db} setDb={setDb} onNavigate={navegarPara}/>;
      case "captacao": return <PageCaptacao db={db} setDb={setDb}/>;
      case "dashboard": return <PageDashboard db={db} setDb={setDb} onNavigate={navegarPara}/>;
      case "central_work": return <PageCentralWork db={db} setDb={setDb} onNavigate={navegarPara}/>;
      case "estoque": return <PageEstoque db={db} onAdd={addProduto} onEdit={editProduto} onDelete={delProduto}/>;
      case "pedidos": return <><CartaoLote db={db} setDb={setDb}/><PagePedidos db={db} onAdd={addPedido} onEdit={editPedido} onDelete={delPedido} onUpdateMeta={updateMeta} statusInicial={statusFiltroPedidos} mesInicial={mesFiltroPedidos}/></>;
      case "crm": return <PageCRM db={db} setDb={setDb} onNavigate={navegarPara}/>;
      case "custo": return <>{abasFinanceiro}<PageCusto db={db} setDb={setDb}/></>;
      case "caixa": return <>{abasFinanceiro}<CartaoCaixaReal db={db} setDb={setDb}/><PageCaixa db={db} setDb={setDb}/></>;
      case "tarefas": return <PageTarefas db={db} setDb={setDb}/>;
      case "fornecedor": return <PageFornecedor db={db} setDb={setDb}/>;
      case "ecossistema": return <PageEcossistema db={db} setDb={setDb}/>;
      case "academia": return <PageAcademia db={db} setDb={setDb}/>;
      case "backup": return <><CartaoRegras db={db} setDb={setDb}/><PaginaBackup/></>;
      default: return null;
    }
  };

  return(
    <div className="t11-app" style={{display:"flex",width:"100%",height:"100vh",overflow:"hidden",
      background:escuro?"#0b0b0f":"#F5F6FA",
      fontFamily:"-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"}}>
      <Sidebar page={page} setPage={setPage} onLogout={logout} escuro={escuro} setEscuro={setEscuro}/>
      <div style={{flex:"1 1 auto",minWidth:0,width:"100%",display:"flex",flexDirection:"column",
        height:"100vh",overflowY:"auto"}}>
        <Topbar page={page} busca={busca} setBusca={setBusca} onRefresh={()=>{const novo=loadDB().db;if(novo)setDb(novo);}} escuro={escuro}/>
        <BuscaResultados resultado={resultadoBusca} onClose={()=>setBusca("")}/>
        <div style={{padding:"20px 22px 40px",flex:1,width:"100%",boxSizing:"border-box"}}>
          {falhaGravacao&&<Alert type="error"><strong>Não consegui salvar neste aparelho.</strong> Baixe um backup antes de fechar.</Alert>}
          {page!=="backup"&&!(ultimoBackup()&&diasDesde(ultimoBackup())<7)&&db.pedidos.length>0&&
            <Alert type="warning">Faça um backup: não há um recente neste aparelho.
              <button onClick={()=>setPage("backup")} style={{marginLeft:"auto",cursor:"pointer",fontWeight:700}}>Fazer agora</button></Alert>}
          {renderPage()}
        </div>
      </div>

      {modalPedido&&(
        <Modal title={modalPedido.modo==="editar"?`Editar Pedido #${modalPedido.item?.id}`:"Novo Pedido"} onClose={()=>setModalPedido(null)} wide>
          <FormPedido inicial={modalPedido.item} produtos={db.produtos}
            onSave={salvarPedido} onClose={()=>setModalPedido(null)}/>
        </Modal>
      )}
      {modalProduto&&(
        <Modal title={modalProduto.modo==="editar"?"Editar Produto":"Novo Produto"} onClose={()=>setModalProduto(null)} wide>
          <FormProduto inicial={modalProduto.item}
            onSave={salvarProduto} onClose={()=>setModalProduto(null)}/>
        </Modal>
      )}
    </div>
  );
}
