import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { ReactNode, useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import Svg, { Circle, Line, Polyline, Text as SvgText } from "react-native-svg";
import { supabase } from "../supabase";
import { cores } from "../tema";

type Icone = keyof typeof Ionicons.glyphMap;

type PontoGrafico = {
  chave: string;
  label: string;
  valor: number;
};

type ModoGrafico = "dia" | "hora";

type VendaRegistro = {
  valor_total: number;
  data_venda?: string;
  created_at?: string;
};

const GAP = 14;
const AZUL_CLARO = "#0284c7";
const VERDE_RECEITA = "#047857";

// Cores discretas de apoio para os ícones dos cartões
const TONS = {
  azul: { cor: cores.primaria, fundo: "#f1f5f9" },
  verde: { cor: VERDE_RECEITA, fundo: "#ecfdf5" },
  roxo: { cor: "#5b21b6", fundo: "#f5f3ff" },
  ambar: { cor: "#b45309", fundo: "#fffbeb" },
  vermelho: { cor: "#b91c1c", fundo: "#fef2f2" },
  cinza: { cor: "#64748b", fundo: "#f8fafc" },
};
type Tom = keyof typeof TONS;

// Alert.alert não funciona no navegador (react-native-web), então no web usamos window.alert
function avisar(titulo: string, mensagem?: string) {
  if (Platform.OS === "web") {
    window.alert(mensagem ? `${titulo}\n\n${mensagem}` : titulo);
  } else {
    Alert.alert(titulo, mensagem);
  }
}

const transicaoWeb: any =
  Platform.OS === "web"
    ? {
        transitionProperty: "border-color, background-color",
        transitionDuration: "140ms",
      }
    : {};

function montarSerieMesPorDia(
  vendas: VendaRegistro[],
  referencia: Date,
): PontoGrafico[] {
  const ano = referencia.getFullYear();
  const mes = referencia.getMonth();
  const totalDias = new Date(ano, mes + 1, 0).getDate();
  const fimHoje = new Date(ano, mes, referencia.getDate() + 1);

  const acumuladoPorDia = new Map<number, number>();
  for (let d = 1; d <= totalDias; d++) {
    acumuladoPorDia.set(d, 0);
  }

  for (const venda of vendas) {
    const dataStr = venda.data_venda || venda.created_at;
    if (!dataStr) continue;
    const data = new Date(dataStr);
    if (Number.isNaN(data.getTime())) continue;

    if (
      data.getFullYear() === ano &&
      data.getMonth() === mes &&
      data < fimHoje
    ) {
      const dia = data.getDate();
      acumuladoPorDia.set(
        dia,
        (acumuladoPorDia.get(dia) ?? 0) + Number(venda.valor_total || 0),
      );
    }
  }

  return Array.from({ length: totalDias }, (_, i) => {
    const dia = i + 1;
    const rotulo = String(dia).padStart(2, "0");
    return {
      chave: `dia-${dia}`,
      label: rotulo,
      valor: acumuladoPorDia.get(dia) ?? 0,
    };
  });
}

function montarSerieMesPorHora(
  vendas: VendaRegistro[],
  referencia: Date,
): PontoGrafico[] {
  const ano = referencia.getFullYear();
  const mes = referencia.getMonth();
  const fimHoje = new Date(ano, mes, referencia.getDate() + 1);

  const acumuladoPorHora = new Array<number>(24).fill(0);

  for (const venda of vendas) {
    const dataStr = venda.data_venda || venda.created_at;
    if (!dataStr) continue;
    const data = new Date(dataStr);
    if (Number.isNaN(data.getTime())) continue;

    if (
      data.getFullYear() === ano &&
      data.getMonth() === mes &&
      data < fimHoje
    ) {
      const hora = data.getHours();
      if (hora >= 0 && hora < 24) {
        acumuladoPorHora[hora] += Number(venda.valor_total || 0);
      }
    }
  }

  return acumuladoPorHora.map((valor, h) => ({
    chave: `hora-${h}`,
    label: `${String(h).padStart(2, "0")}h`,
    valor,
  }));
}

export default function Dashboard() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const largo = width >= 900;
  const medio = width >= 600;
  const colunas = largo ? 3 : medio ? 2 : 1;

  const [nome, setNome] = useState("");
  const [totalProdutos, setTotalProdutos] = useState(0);
  const [estoqueBaixo, setEstoqueBaixo] = useState(0);
  const [produtosEsgotados, setProdutosEsgotados] = useState(0);
  const [totalVendas, setTotalVendas] = useState(0);
  const [faturamento, setFaturamento] = useState(0);

  const [vendasHoje, setVendasHoje] = useState(0);
  const [faturamentoHoje, setFaturamentoHoje] = useState(0);
  const [faturamentoMes, setFaturamentoMes] = useState(0);
  const [ticketMedio, setTicketMedio] = useState(0);
  const [vendasMesLista, setVendasMesLista] = useState<VendaRegistro[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [atualizando, setAtualizando] = useState(false);

  const dataHoje = useMemo(() => {
    const texto = new Date().toLocaleDateString("pt-BR", {
      weekday: "long",
      day: "numeric",
      month: "long",
    });
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  }, []);

  const nomeMesAtual = useMemo(() => {
    const texto = new Date().toLocaleDateString("pt-BR", {
      month: "long",
      year: "numeric",
    });
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  }, []);

  useFocusEffect(
    useCallback(() => {
      carregarDashboard();
    }, []),
  );

  // ---- lógica de dados (inalterada + dados do mês para filtro por dia/hora) ----
  async function carregarDashboard() {
    try {
      const { data: usuarioData, error: usuarioErro } =
        await supabase.auth.getUser();

      if (usuarioErro || !usuarioData.user) {
        router.replace("/");
        return;
      }

      const { data: perfil, error: perfilErro } = await supabase
        .from("usuarios")
        .select("nome, otica_id, ativo")
        .eq("id", usuarioData.user.id)
        .single();

      if (perfilErro || !perfil || !perfil.ativo) {
        avisar("Erro", "Não foi possível carregar seu perfil.");
        return;
      }

      const nomeMeta = usuarioData.user.user_metadata?.nome;
      setNome(perfil.nome || nomeMeta || "");

      const { data: produtos, error: produtosErro } = await supabase
        .from("produtos")
        .select("id, estoque, limite_estoque_baixo")
        .eq("otica_id", perfil.otica_id)
        .eq("ativo", true);

      if (produtosErro) throw produtosErro;

      setTotalProdutos(produtos?.length ?? 0);

      setEstoqueBaixo(
        produtos?.filter(
          (produto) =>
            produto.estoque > 0 &&
            produto.estoque <= (produto.limite_estoque_baixo ?? 5),
        ).length ?? 0,
      );

      setProdutosEsgotados(
        produtos?.filter((produto) => produto.estoque === 0).length ?? 0,
      );

      const { data: vendas, error: vendasErro } = await supabase
        .from("vendas")
        .select("valor_total, data_venda, created_at")
        .eq("otica_id", perfil.otica_id);

      if (vendasErro) throw vendasErro;

      const listaVendas = vendas ?? [];

      const agora = new Date();

      const inicioHoje = new Date(
        agora.getFullYear(),
        agora.getMonth(),
        agora.getDate(),
      );

      const inicioAmanha = new Date(
        agora.getFullYear(),
        agora.getMonth(),
        agora.getDate() + 1,
      );

      const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);

      const vendasDoDia = listaVendas.filter((venda) => {
        const data = new Date(venda.data_venda || venda.created_at);
        return data >= inicioHoje && data < inicioAmanha;
      });

      const vendasDoMes = listaVendas.filter((venda) => {
        const data = new Date(venda.data_venda || venda.created_at);
        return data >= inicioMes && data < inicioAmanha;
      });

      const totalFaturamento = listaVendas.reduce(
        (soma, venda) => soma + Number(venda.valor_total),
        0,
      );

      const totalHoje = vendasDoDia.reduce(
        (soma, venda) => soma + Number(venda.valor_total),
        0,
      );

      const totalMes = vendasDoMes.reduce(
        (soma, venda) => soma + Number(venda.valor_total),
        0,
      );

      setTotalVendas(listaVendas.length);
      setFaturamento(totalFaturamento);
      setVendasHoje(vendasDoDia.length);
      setFaturamentoHoje(totalHoje);
      setFaturamentoMes(totalMes);
      setTicketMedio(
        listaVendas.length > 0 ? totalFaturamento / listaVendas.length : 0,
      );
      setVendasMesLista(vendasDoMes);
    } catch (erro) {
      console.error("Erro ao carregar dashboard:", erro);
      avisar("Erro", "Não foi possível carregar os dados.");
    } finally {
      setCarregando(false);
    }
  }

  async function sair() {
    const { error } = await supabase.auth.signOut();

    if (error) {
      avisar("Erro", "Não foi possível sair da conta.");
      return;
    }

    router.replace("/");
  }

  function formatarPreco(valor: number) {
    return valor.toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });
  }

  async function atualizar() {
    setAtualizando(true);
    await carregarDashboard();
    setAtualizando(false);
  }

  function saudacao() {
    const hora = new Date().getHours();
    if (hora < 12) return "Bom dia";
    if (hora < 18) return "Boa tarde";
    return "Boa noite";
  }

  // ---- carregando ----
  if (carregando) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="small" color={cores.primaria} />
        <Text style={styles.loadingText}>Carregando painel...</Text>
      </View>
    );
  }

  const nomeUsuario = nome.trim();
  const padH = largo ? 32 : 18;
  const mostrarMenuMobile = !largo;

  return (
    <View style={styles.tela}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={{
          alignItems: "center",
          paddingBottom: mostrarMenuMobile ? 96 : 48,
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={atualizando}
            onRefresh={atualizar}
            tintColor={cores.primaria}
          />
        }
      >
        <View style={[styles.conteudo, { paddingHorizontal: padH }]}>
          {/* ---------- Cabeçalho minimalista ---------- */}
          <View style={styles.header}>
            <View style={styles.marca}>
              <Text style={styles.brand}>Vision</Text>
              {medio && (
                <>
                  <View style={styles.divisorVertical} />
                  <Text style={styles.subtitle}>Painel administrativo</Text>
                </>
              )}
            </View>

            <Pressable
              onPress={sair}
              accessibilityRole="button"
              accessibilityLabel="Sair da conta"
              style={(estado: any) => [
                styles.logout,
                transicaoWeb,
                estado.hovered && {
                  backgroundColor: "#f8fafc",
                  borderColor: "#cbd5e1",
                },
                estado.pressed && { opacity: 0.75 },
              ]}
            >
              <Ionicons name="log-out-outline" size={16} color="#475569" />
              <Text style={styles.logoutText}>Sair</Text>
            </Pressable>
          </View>

          {/* ---------- Resumo principal ---------- */}
          <View style={[styles.hero, largo && styles.heroLargo]}>
            <View style={largo ? { flex: 1 } : undefined}>
              <Text style={styles.heroData}>{dataHoje}</Text>
              <Text style={styles.heroTitulo}>
                {saudacao()}
                {nomeUsuario ? (
                  <>
                    , <Text style={styles.heroNomeDestaque}>{nomeUsuario}</Text>
                  </>
                ) : (
                  ""
                )}
              </Text>
              <Text style={styles.heroTexto}>
                Resumo operacional da sua ótica.
              </Text>
            </View>

            <View style={[styles.heroValorBox, largo && { minWidth: 260 }]}>
              <Text style={styles.heroValorLabel}>Faturamento do mês</Text>
              <Text
                style={[styles.heroValor, largo && styles.heroValorLargo]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {formatarPreco(faturamentoMes)}
              </Text>
            </View>
          </View>

          {/* ---------- Gráfico linear do faturamento do mês ---------- */}
          <Secao titulo="Faturamento do mês" dica={nomeMesAtual} />
          <GraficoFaturamentoMes
            vendasMes={vendasMesLista}
            totalMes={faturamentoMes}
            formatarPreco={formatarPreco}
          />

          {/* ---------- Vendas ---------- */}
          <Secao titulo="Vendas" dica="Resumo de hoje" />
          <Grade
            colunas={colunas}
            itens={[
              <Metrica
                key="vendas-hoje"
                icone="receipt-outline"
                label="Vendas hoje"
                valor={String(vendasHoje)}
                tom="azul"
                horizontal={colunas === 1}
              />,
              <Metrica
                key="fat-hoje"
                icone="cash-outline"
                label="Faturamento hoje"
                valor={formatarPreco(faturamentoHoje)}
                tom="verde"
                horizontal={colunas === 1}
              />,
              <Metrica
                key="ticket"
                icone="pricetag-outline"
                label="Ticket médio"
                valor={formatarPreco(ticketMedio)}
                tom="roxo"
                horizontal={colunas === 1}
              />,
            ]}
          />

          {/* ---------- Estoque ---------- */}
          <Secao titulo="Estoque" dica="Situação dos produtos ativos" />
          <Grade
            colunas={colunas}
            itens={[
              <Metrica
                key="ativos"
                icone="cube-outline"
                label="Produtos ativos"
                valor={String(totalProdutos)}
                tom="azul"
                horizontal={colunas === 1}
              />,
              <Metrica
                key="baixo"
                icone="warning-outline"
                label="Estoque baixo"
                valor={String(estoqueBaixo)}
                tom={estoqueBaixo > 0 ? "ambar" : "cinza"}
                alerta={
                  estoqueBaixo > 0 ? { cor: "#fcd34d", selo: "Repor" } : undefined
                }
                horizontal={colunas === 1}
              />,
              <Metrica
                key="esgotados"
                icone="close-circle-outline"
                label="Esgotados"
                valor={String(produtosEsgotados)}
                tom={produtosEsgotados > 0 ? "vermelho" : "cinza"}
                alerta={
                  produtosEsgotados > 0
                    ? { cor: "#fca5a5", selo: "Urgente" }
                    : undefined
                }
                horizontal={colunas === 1}
              />,
            ]}
          />

          {/* ---------- Acesso rápido ---------- */}
          <Secao titulo="Acesso rápido" dica="Vá direto ao que importa" />
          <Grade
            colunas={largo ? 3 : 1}
            itens={[
              <Acao
                key="produtos"
                icone="cube-outline"
                tom="azul"
                titulo="Produtos e estoque"
                descricao="Consulte os produtos cadastrados, quantidades e níveis de estoque."
                onPress={() => router.push("/produtos")}
                rodape={
                  <View style={styles.chip}>
                    <Text style={styles.chipTexto}>
                      {totalProdutos}{" "}
                      {totalProdutos === 1
                        ? "produto ativo"
                        : "produtos ativos"}
                    </Text>
                  </View>
                }
              />,
              <Acao
                key="vendas"
                icone="cart-outline"
                tom="verde"
                titulo="Vendas"
                descricao="Registre vendas e atualize o estoque automaticamente."
                onPress={() => router.push("/vendas")}
                rodape={
                  <View style={styles.botao}>
                    <Ionicons
                      name="add-circle-outline"
                      size={18}
                      color="#fff"
                    />
                    <Text style={styles.textoBotao}>Registrar venda</Text>
                  </View>
                }
              />,
              <Acao
                key="historico"
                icone="time-outline"
                tom="roxo"
                titulo="Histórico de vendas"
                descricao="Consulte as vendas realizadas e o faturamento acumulado."
                onPress={() => router.push("/historico-vendas")}
                rodape={
                  <View style={styles.chip}>
                    <Text style={styles.chipTexto} numberOfLines={1}>
                      {totalVendas} {totalVendas === 1 ? "venda" : "vendas"} ·{" "}
                      {formatarPreco(faturamento)}
                    </Text>
                  </View>
                }
              />,
            ]}
          />
        </View>
      </ScrollView>

      {/* ---------- Menu de navegação mobile ---------- */}
      {mostrarMenuMobile && (
        <View style={styles.navMobile} accessibilityRole="navigation">
          <ItemNavMobile
            icone="grid-outline"
            rotulo="Início"
            ativo
            onPress={() => {}}
          />
          <ItemNavMobile
            icone="cube-outline"
            rotulo="Produtos"
            onPress={() => router.push("/produtos")}
          />
          <ItemNavMobile
            icone="cart-outline"
            rotulo="Vendas"
            onPress={() => router.push("/vendas")}
          />
          <ItemNavMobile
            icone="time-outline"
            rotulo="Histórico"
            onPress={() => router.push("/historico-vendas")}
          />
        </View>
      )}
    </View>
  );
}

/* ====================== Componentes visuais ====================== */

function GraficoFaturamentoMes({
  vendasMes,
  totalMes,
  formatarPreco,
}: {
  vendasMes: VendaRegistro[];
  totalMes: number;
  formatarPreco: (valor: number) => string;
}) {
  const [modo, setModo] = useState<ModoGrafico>("dia");

  const dados = useMemo(() => {
    const agora = new Date();
    return modo === "dia"
      ? montarSerieMesPorDia(vendasMes, agora)
      : montarSerieMesPorHora(vendasMes, agora);
  }, [vendasMes, modo]);

  const maxValor = useMemo(
    () => Math.max(...dados.map((d) => d.valor), 1),
    [dados],
  );

  const maiorPonto = useMemo(() => {
    if (dados.length === 0) return null;
    let melhor = dados[0];
    for (const item of dados) {
      if (item.valor > melhor.valor) melhor = item;
    }
    return melhor.valor > 0 ? melhor : null;
  }, [dados]);

  const pontosAtivos = useMemo(
    () => dados.filter((d) => d.valor > 0).length,
    [dados],
  );

  const viewBoxWidth = 640;
  const viewBoxHeight = 190;
  const esquerda = 18;
  const direita = 18;
  const topo = 16;
  const base = 158;
  const alturaUtil = base - topo;
  const larguraUtil = viewBoxWidth - esquerda - direita;
  const count = Math.max(dados.length, 1);

  const coordenadas = useMemo(
    () =>
      dados.map((ponto, idx) => {
        const x =
          count === 1
            ? esquerda + larguraUtil / 2
            : esquerda + (idx * larguraUtil) / (count - 1);
        const y = base - (ponto.valor / maxValor) * alturaUtil;
        return { ...ponto, x, y, idx };
      }),
    [dados, count, esquerda, larguraUtil, base, maxValor, alturaUtil],
  );

  const pontosPolyline = useMemo(
    () => coordenadas.map((p) => `${p.x},${p.y}`).join(" "),
    [coordenadas],
  );

  const descricaoResumo = useMemo(() => {
    if (pontosAtivos === 0) {
      return "Nenhuma venda registrada neste mês até o momento.";
    }
    if (modo === "dia") {
      return `${pontosAtivos} ${pontosAtivos === 1 ? "dia com venda" : "dias com venda"}${maiorPonto ? ` · Pico no dia ${maiorPonto.label} (${formatarPreco(maiorPonto.valor)})` : ""}`;
    }
    return `${pontosAtivos} ${pontosAtivos === 1 ? "hora com venda" : "horas com venda"}${maiorPonto ? ` · Pico às ${maiorPonto.label} (${formatarPreco(maiorPonto.valor)})` : ""}`;
  }, [pontosAtivos, modo, maiorPonto, formatarPreco]);

  return (
    <View style={styles.graficoMesCard}>
      <View style={styles.graficoMesTopo}>
        <View style={{ flex: 1 }}>
          <Text style={styles.graficoMesTitulo}>
            {modo === "dia" ? "Evolução por dia" : "Evolução por hora"}
          </Text>
          <Text style={styles.graficoMesSubtitulo}>{descricaoResumo}</Text>
        </View>

        <View style={styles.graficoControlesDireita}>
          <View style={styles.filtroGrupo}>
            <TouchableOpacity
              style={[
                styles.filtroBotao,
                modo === "dia" && styles.filtroBotaoAtivo,
              ]}
              onPress={() => setModo("dia")}
              activeOpacity={0.75}
            >
              <Text
                style={[
                  styles.filtroTexto,
                  modo === "dia" && styles.filtroTextoAtivo,
                ]}
              >
                Dia
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.filtroBotao,
                modo === "hora" && styles.filtroBotaoAtivo,
              ]}
              onPress={() => setModo("hora")}
              activeOpacity={0.75}
            >
              <Text
                style={[
                  styles.filtroTexto,
                  modo === "hora" && styles.filtroTextoAtivo,
                ]}
              >
                Hora
              </Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.graficoMesTotal}>{formatarPreco(totalMes)}</Text>
        </View>
      </View>

      <View style={styles.graficoMesArea}>
        <Svg
          width="100%"
          height={190}
          viewBox={`0 0 ${viewBoxWidth} ${viewBoxHeight}`}
        >
          <Line
            x1={esquerda}
            y1={topo + alturaUtil * 0.5}
            x2={viewBoxWidth - direita}
            y2={topo + alturaUtil * 0.5}
            stroke="#f1f5f9"
            strokeWidth="1"
            strokeDasharray="3 3"
          />

          <Line
            x1={esquerda}
            y1={base}
            x2={viewBoxWidth - direita}
            y2={base}
            stroke="#e2e8f0"
            strokeWidth="1"
          />

          {coordenadas.length > 0 && (
            <Polyline
              points={pontosPolyline}
              fill="none"
              stroke={AZUL_CLARO}
              strokeWidth="2.2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {coordenadas.map((ponto) => {
            const passoRotulo = modo === "dia" ? 5 : 4;
            const mostrarRotulo =
              ponto.idx === 0 ||
              (ponto.idx + 1) % passoRotulo === 0 ||
              ponto.idx === coordenadas.length - 1;

            return (
              <React.Fragment key={ponto.chave}>
                <Circle
                  cx={ponto.x}
                  cy={ponto.y}
                  r={ponto.valor > 0 ? 3.5 : 2}
                  fill={ponto.valor > 0 ? AZUL_CLARO : "#cbd5e1"}
                />

                {mostrarRotulo && (
                  <SvgText
                    x={ponto.x}
                    y={178}
                    fontSize="10"
                    fill="#64748b"
                    textAnchor="middle"
                  >
                    {ponto.label}
                  </SvgText>
                )}
              </React.Fragment>
            );
          })}
        </Svg>
      </View>
    </View>
  );
}

function ItemNavMobile({
  icone,
  rotulo,
  ativo,
  onPress,
}: {
  icone: Icone;
  rotulo: string;
  ativo?: boolean;
  onPress: () => void;
}) {
  const corItem = ativo ? cores.primaria : "#64748b";

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      style={({ pressed }) => [
        styles.navMobileItem,
        pressed && { opacity: 0.7 },
      ]}
    >
      <Ionicons name={icone} size={20} color={corItem} />
      <Text
        style={[
          styles.navMobileLabel,
          { color: corItem, fontWeight: ativo ? "700" : "500" },
        ]}
        numberOfLines={1}
      >
        {rotulo}
      </Text>
    </Pressable>
  );
}

function Secao({ titulo, dica }: { titulo: string; dica: string }) {
  return (
    <View style={styles.secao}>
      <Text style={styles.secaoTitulo}>{titulo}</Text>
      <Text style={styles.secaoDica}>{dica}</Text>
    </View>
  );
}

// Distribui os itens em linhas com N colunas; um item sozinho na última linha ocupa a largura toda
function Grade({ itens, colunas }: { itens: ReactNode[]; colunas: number }) {
  const linhas: ReactNode[][] = [];
  for (let i = 0; i < itens.length; i += colunas) {
    linhas.push(itens.slice(i, i + colunas));
  }

  return (
    <View style={{ gap: GAP }}>
      {linhas.map((linha, i) => (
        <View key={i} style={{ flexDirection: "row", gap: GAP }}>
          {linha.map((item, j) => (
            <View key={j} style={{ flex: 1 }}>
              {item}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

function Metrica({
  icone,
  label,
  valor,
  tom,
  alerta,
  horizontal,
}: {
  icone: Icone;
  label: string;
  valor: string;
  tom: Tom;
  alerta?: { cor: string; selo: string };
  horizontal?: boolean;
}) {
  const t = TONS[tom];

  return (
    <View
      style={[
        styles.card,
        horizontal && styles.cardHorizontal,
        alerta && { borderColor: alerta.cor },
      ]}
    >
      <View style={[styles.cardIcone, { backgroundColor: t.fundo }]}>
        <Ionicons name={icone} size={20} color={t.cor} />
      </View>

      <View style={horizontal ? { flex: 1 } : { marginTop: 14 }}>
        <Text style={styles.cardLabel}>{label}</Text>
        <Text style={styles.cardValue} numberOfLines={1} adjustsFontSizeToFit>
          {valor}
        </Text>
      </View>

      {alerta && (
        <View style={[styles.selo, { backgroundColor: t.fundo }]}>
          <Text style={[styles.seloTexto, { color: t.cor }]}>{alerta.selo}</Text>
        </View>
      )}
    </View>
  );
}

function Acao({
  icone,
  tom,
  titulo,
  descricao,
  onPress,
  rodape,
}: {
  icone: Icone;
  tom: Tom;
  titulo: string;
  descricao: string;
  onPress: () => void;
  rodape: ReactNode;
}) {
  const t = TONS[tom];

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={titulo}
      style={(estado: any) => [
        styles.acao,
        transicaoWeb,
        estado.hovered && {
          borderColor: "#cbd5e1",
          backgroundColor: "#fafbfc",
        },
        estado.pressed && { opacity: 0.92 },
      ]}
    >
      <View>
        <View style={styles.acaoTopo}>
          <View style={[styles.cardIcone, { backgroundColor: t.fundo }]}>
            <Ionicons name={icone} size={20} color={t.cor} />
          </View>
          <Ionicons name="arrow-forward" size={18} color="#94a3b8" />
        </View>

        <Text style={styles.acaoTitulo}>{titulo}</Text>
        <Text style={styles.acaoDescricao}>{descricao}</Text>
      </View>

      <View style={{ marginTop: 16 }}>{rodape}</View>
    </Pressable>
  );
}

/* ============================ Estilos ============================ */

const styles = StyleSheet.create({
  tela: {
    flex: 1,
    backgroundColor: cores.fundo,
  },
  container: {
    flex: 1,
    backgroundColor: cores.fundo,
  },
  conteudo: {
    width: "100%",
    maxWidth: 1120,
    paddingTop: 24,
  },

  // Carregando
  loading: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: cores.fundo,
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontSize: 14,
  },

  // Cabeçalho
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 16,
    marginBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  marca: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  brand: {
    fontSize: 24,
    fontWeight: "700",
    color: "#0f172a",
    letterSpacing: -0.5,
  },
  divisorVertical: {
    width: 1,
    height: 16,
    backgroundColor: "#cbd5e1",
  },
  subtitle: {
    color: "#64748b",
    fontSize: 13,
  },
  logout: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  logoutText: {
    color: "#334155",
    fontWeight: "600",
    fontSize: 13,
  },

  // Bloco principal
  hero: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 16,
    padding: 20,
    gap: 18,
  },
  heroLargo: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 26,
  },
  heroData: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "500",
  },
  heroTitulo: {
    color: "#0f172a",
    fontSize: 24,
    fontWeight: "700",
    letterSpacing: -0.4,
    marginTop: 4,
  },
  heroNomeDestaque: {
    color: AZUL_CLARO,
  },
  heroTexto: {
    color: "#64748b",
    fontSize: 14,
    marginTop: 4,
  },
  heroValorBox: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    padding: 16,
  },
  heroValorLabel: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "500",
  },
  heroValor: {
    color: VERDE_RECEITA,
    fontSize: 24,
    fontWeight: "700",
    letterSpacing: -0.4,
    marginTop: 6,
  },
  heroValorLargo: {
    fontSize: 28,
  },

  // Gráfico do mês
  graficoMesCard: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 14,
    padding: 16,
  },
  graficoMesTopo: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 10,
  },
  graficoMesTitulo: {
    fontSize: 15,
    fontWeight: "700",
    color: "#0f172a",
    letterSpacing: -0.2,
  },
  graficoMesSubtitulo: {
    fontSize: 12.5,
    color: "#64748b",
    marginTop: 2,
    lineHeight: 18,
  },
  graficoControlesDireita: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  filtroGrupo: {
    flexDirection: "row",
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 9,
    padding: 2,
  },
  filtroBotao: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 7,
  },
  filtroBotaoAtivo: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  filtroTexto: {
    fontSize: 12,
    fontWeight: "500",
    color: "#64748b",
  },
  filtroTextoAtivo: {
    color: "#0f172a",
    fontWeight: "600",
  },
  graficoMesTotal: {
    fontSize: 15,
    fontWeight: "700",
    color: VERDE_RECEITA,
  },
  graficoMesArea: {
    width: "100%",
    marginTop: 4,
  },

  // Seções
  secao: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 10,
    marginTop: 26,
    marginBottom: 12,
  },
  secaoTitulo: {
    fontSize: 17,
    fontWeight: "700",
    color: "#0f172a",
    letterSpacing: -0.2,
  },
  secaoDica: {
    fontSize: 13,
    color: "#64748b",
    flexShrink: 1,
  },

  // Cartões de métrica
  card: {
    flex: 1,
    backgroundColor: "#ffffff",
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  cardHorizontal: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  cardIcone: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  cardLabel: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "500",
  },
  cardValue: {
    color: "#0f172a",
    fontSize: 24,
    fontWeight: "700",
    letterSpacing: -0.4,
    marginTop: 3,
  },
  selo: {
    position: "absolute",
    top: 14,
    right: 14,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 999,
  },
  seloTexto: {
    fontSize: 11,
    fontWeight: "600",
  },

  // Cartões de ação
  acao: {
    flex: 1,
    justifyContent: "space-between",
    backgroundColor: "#ffffff",
    padding: 18,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  acaoTopo: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  acaoTitulo: {
    fontSize: 16,
    fontWeight: "700",
    color: "#0f172a",
  },
  acaoDescricao: {
    color: "#64748b",
    marginTop: 5,
    lineHeight: 20,
    fontSize: 13.5,
  },
  chip: {
    alignSelf: "flex-start",
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    maxWidth: "100%",
  },
  chipTexto: {
    color: "#475569",
    fontSize: 12.5,
    fontWeight: "600",
  },
  botao: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    backgroundColor: cores.primaria,
    height: 42,
    borderRadius: 10,
  },
  textoBotao: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "600",
  },

  // Navegação mobile
  navMobile: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    backgroundColor: "#ffffff",
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
    paddingTop: 8,
    paddingBottom: Platform.OS === "ios" ? 22 : 10,
    paddingHorizontal: 8,
  },
  navMobileItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingVertical: 4,
  },
  navMobileLabel: {
    fontSize: 11,
  },
});