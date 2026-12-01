import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import Svg, { Circle, Line, Polyline, Text as SvgText } from "react-native-svg";
import { supabase } from "../supabase";
import { cores } from "../tema";

type ProdutoMaisVendido = {
  produto_id: string;
  nome: string;
  quantidade: number;
  faturamento: number;
};

type Venda = {
  id: string;
  valor_total: number;
  forma_pagamento: string;
  data_venda: string;
  created_at: string;
  cliente_nome?: string | null;
  cliente_cpf?: string | null;
  cliente_telefone?: string | null;
  parcelas?: number | null;
  parcelas_credito?: number | null;
};

function formatarCpfExibicao(cpf?: string | null) {
  if (!cpf) return "";
  const digitos = cpf.replace(/\D/g, "");
  if (digitos.length !== 11) return cpf;
  return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-${digitos.slice(9)}`;
}

function formatarTelefoneExibicao(telefone?: string | null) {
  if (!telefone) return "";
  const digitos = telefone.replace(/\D/g, "");
  if (digitos.length === 10) {
    return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
  }
  if (digitos.length === 11) {
    return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`;
  }
  return telefone;
}

export default function HistoricoVendas() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const largo = width >= 900;
  const medio = width >= 600;

  const [vendas, setVendas] = useState<Venda[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [atualizando, setAtualizando] = useState(false);
  const [buscaData, setBuscaData] = useState("");
  const [vendaSelecionada, setVendaSelecionada] = useState<string | null>(null);
  const [itensVenda, setItensVenda] = useState<
    {
      venda_id: string;
      produto_id: string;
      quantidade: number;
      subtotal: number;
    }[]
  >([]);
  const [nomesProdutos, setNomesProdutos] = useState<
    { id: string; nome: string }[]
  >([]);
  const [periodo, setPeriodo] = useState<"hoje" | "7dias" | "mes" | "ano">(
    "hoje",
  );
  const [produtosMaisVendidos, setProdutosMaisVendidos] = useState<
    ProdutoMaisVendido[]
  >([]);

  useEffect(() => {
    const agora = new Date();
    const inicio = new Date(agora);

    if (periodo === "hoje") {
      inicio.setHours(0, 0, 0, 0);
    } else if (periodo === "7dias") {
      inicio.setDate(inicio.getDate() - 6);
      inicio.setHours(0, 0, 0, 0);
    } else if (periodo === "mes") {
      inicio.setDate(1);
      inicio.setHours(0, 0, 0, 0);
    } else {
      inicio.setMonth(0, 1);
      inicio.setHours(0, 0, 0, 0);
    }

    const amanha = new Date(agora);
    amanha.setDate(amanha.getDate() + 1);
    amanha.setHours(0, 0, 0, 0);

    const idsPeriodo = new Set(
      vendas
        .filter((venda) => {
          const data = new Date(venda.data_venda || venda.created_at);
          return data >= inicio && data < amanha;
        })
        .map((venda) => venda.id),
    );

    const resumo = new Map<
      string,
      { quantidade: number; faturamento: number }
    >();

    for (const item of itensVenda) {
      if (!idsPeriodo.has(item.venda_id)) continue;

      const atual = resumo.get(item.produto_id) ?? {
        quantidade: 0,
        faturamento: 0,
      };

      atual.quantidade += Number(item.quantidade);
      atual.faturamento += Number(item.subtotal);
      resumo.set(item.produto_id, atual);
    }

    const ranking = nomesProdutos
      .map((produto) => ({
        produto_id: produto.id,
        nome: produto.nome,
        quantidade: resumo.get(produto.id)?.quantidade ?? 0,
        faturamento: resumo.get(produto.id)?.faturamento ?? 0,
      }))
      .filter((produto) => produto.quantidade > 0)
      .sort((a, b) => b.quantidade - a.quantidade);

    setProdutosMaisVendidos(ranking);
  }, [periodo, vendas, itensVenda, nomesProdutos]);

  const carregarVendas = useCallback(async () => {
    try {
      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError || !authData.user) {
        Alert.alert("Sessão expirada", "Faça login novamente.");
        router.replace("/");
        return;
      }

      const { data: perfil, error: perfilError } = await supabase
        .from("usuarios")
        .select("otica_id, ativo")
        .eq("id", authData.user.id)
        .single();

      if (perfilError) throw perfilError;

      if (!perfil?.ativo || !perfil.otica_id) {
        Alert.alert("Acesso bloqueado", "Usuário inativo ou sem ótica.");
        return;
      }

      const { data, error } = await supabase
        .from("vendas")
        .select("*")
        .eq("otica_id", perfil.otica_id)
        .order("created_at", { ascending: false });

      if (error) throw error;

      setVendas((data ?? []) as Venda[]);

      const todosIdsVendas = (data ?? []).map((venda) => venda.id);

      if (todosIdsVendas.length === 0) {
        setItensVenda([]);
        setNomesProdutos([]);
      } else {
        const { data: itens, error: itensErro } = await supabase
          .from("itens_venda")
          .select("venda_id, produto_id, quantidade, subtotal")
          .in("venda_id", todosIdsVendas);

        if (itensErro) throw itensErro;

        setItensVenda(itens ?? []);

        const idsProdutos = [
          ...new Set((itens ?? []).map((item) => item.produto_id)),
        ];

        if (idsProdutos.length === 0) {
          setNomesProdutos([]);
        } else {
          const { data: produtos, error: produtosErro } = await supabase
            .from("produtos")
            .select("id, nome")
            .in("id", idsProdutos)
            .eq("otica_id", perfil.otica_id);

          if (produtosErro) throw produtosErro;

          setNomesProdutos(produtos ?? []);
        }
      }
    } catch (error) {
      Alert.alert(
        "Erro",
        error instanceof Error
          ? error.message
          : "Não foi possível carregar o histórico.",
      );
    } finally {
      setCarregando(false);
      setAtualizando(false);
    }
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      carregarVendas();
    }, [carregarVendas]),
  );

  function formatarBuscaData(valor: string) {
    const numeros = valor.replace(/\D/g, "").slice(0, 8);

    if (numeros.length <= 2) {
      return numeros;
    }

    if (numeros.length <= 4) {
      return `${numeros.slice(0, 2)}/${numeros.slice(2)}`;
    }

    return `${numeros.slice(0, 2)}/${numeros.slice(2, 4)}/${numeros.slice(4)}`;
  }

  function formatarPreco(valor: number) {
    return Number(valor).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });
  }

  function formatarData(data: string) {
    const dataConvertida = new Date(data);

    if (Number.isNaN(dataConvertida.getTime())) {
      return "Data indisponível";
    }

    return dataConvertida.toLocaleString("pt-BR");
  }

  const agora = new Date();
  const inicioPeriodo = new Date(agora);
  if (periodo === "hoje") {
    inicioPeriodo.setHours(0, 0, 0, 0);
  } else if (periodo === "7dias") {
    inicioPeriodo.setDate(inicioPeriodo.getDate() - 6);
    inicioPeriodo.setHours(0, 0, 0, 0);
  } else if (periodo === "mes") {
    inicioPeriodo.setDate(1);
    inicioPeriodo.setHours(0, 0, 0, 0);
  } else {
    inicioPeriodo.setMonth(0, 1);
    inicioPeriodo.setHours(0, 0, 0, 0);
  }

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

  const dataDaVenda = (venda: Venda) =>
    new Date(venda.data_venda || venda.created_at);

  const vendasFiltradas = vendas.filter((venda) => {
    const data = dataDaVenda(venda);

    if (buscaData.length > 0) {
      if (buscaData.length !== 10) return false;

      const [dia, mes, ano] = buscaData.split("/").map(Number);

      if (
        data.getDate() !== dia ||
        data.getMonth() + 1 !== mes ||
        data.getFullYear() !== ano
      ) {
        return false;
      }

      return true;
    }

    return data >= inicioPeriodo && data < inicioAmanha;
  });

  const vendasHoje = vendas.filter((venda) => {
    const data = dataDaVenda(venda);
    return data >= inicioHoje && data < inicioAmanha;
  });

  const vendasMes = vendas.filter((venda) => {
    const data = dataDaVenda(venda);
    return data >= inicioMes && data < inicioAmanha;
  });

  const faturamento = vendasFiltradas.reduce(
    (soma, venda) => soma + Number(venda.valor_total),
    0,
  );

  const faturamentoHoje = vendasHoje.reduce(
    (soma, venda) => soma + Number(venda.valor_total),
    0,
  );

  const faturamentoMes = vendasMes.reduce(
    (soma, venda) => soma + Number(venda.valor_total),
    0,
  );

  const ticketMedio =
    vendasFiltradas.length > 0 ? faturamento / vendasFiltradas.length : 0;

  const dadosGrafico = (() => {
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);

    let pontos: { label: string; valor: number }[] = [];

    if (periodo === "hoje") {
      pontos = Array.from({ length: 24 }, (_, i) => ({
        label: `${String(i).padStart(2, "0")}h`,
        valor: 0,
      }));
    } else if (periodo === "7dias") {
      pontos = Array.from({ length: 7 }, (_, i) => {
        const data = new Date(hoje);
        data.setDate(hoje.getDate() - (6 - i));

        return {
          label: `${String(data.getDate()).padStart(2, "0")}/${String(
            data.getMonth() + 1,
          ).padStart(2, "0")}`,
          valor: 0,
        };
      });
    } else if (periodo === "mes") {
      const ano = hoje.getFullYear();
      const mes = hoje.getMonth();
      const quantidadeDias = new Date(ano, mes + 1, 0).getDate();

      pontos = Array.from({ length: quantidadeDias }, (_, i) => ({
        label: String(i + 1).padStart(2, "0"),
        valor: 0,
      }));
    } else {
      const meses = [
        "Jan",
        "Fev",
        "Mar",
        "Abr",
        "Mai",
        "Jun",
        "Jul",
        "Ago",
        "Set",
        "Out",
        "Nov",
        "Dez",
      ];

      pontos = meses.map((mes) => ({
        label: mes,
        valor: 0,
      }));
    }

    for (const venda of vendasFiltradas) {
      const data = dataDaVenda(venda);
      let indice = -1;

      if (periodo === "hoje") {
        indice = data.getHours();
      } else if (periodo === "7dias") {
        const diaVenda = new Date(data);
        diaVenda.setHours(0, 0, 0, 0);

        const diferenca = Math.round(
          (diaVenda.getTime() - (hoje.getTime() - 6 * 86400000)) / 86400000,
        );

        indice = diferenca;
      } else if (periodo === "mes") {
        indice = data.getDate() - 1;
      } else {
        indice = data.getMonth();
      }

      if (indice >= 0 && indice < pontos.length) {
        pontos[indice].valor += Number(venda.valor_total);
      }
    }

    return pontos;
  })();

  if (carregando) {
    return (
      <View style={styles.centralizado}>
        <ActivityIndicator size="small" color={cores.primaria} />
        <Text style={styles.textoAuxiliar}>Carregando vendas...</Text>
      </View>
    );
  }

  const padH = largo ? 32 : 18;
  const periodos: { chave: "hoje" | "7dias" | "mes" | "ano"; rotulo: string }[] = [
    { chave: "hoje", rotulo: "Hoje" },
    { chave: "7dias", rotulo: "Últimos 7 dias" },
    { chave: "mes", rotulo: "Este mês" },
    { chave: "ano", rotulo: "Este ano" },
  ];

  return (
    <View style={styles.container}>
      <FlatList
        data={vendasFiltradas}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.lista,
          { paddingHorizontal: padH, paddingTop: 24, paddingBottom: 40 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={atualizando}
            onRefresh={() => {
              setAtualizando(true);
              carregarVendas();
            }}
            tintColor={cores.primaria}
          />
        }
        ListHeaderComponent={
          <View style={styles.blocoTopo}>
            <View style={styles.cabecalho}>
              <Pressable
                onPress={() => router.back()}
                accessibilityRole="button"
                accessibilityLabel="Voltar"
                style={({ pressed }) => [
                  styles.botaoVoltarTopo,
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Ionicons name="arrow-back" size={18} color="#334155" />
              </Pressable>

              <View style={{ flex: 1 }}>
                <Text style={styles.titulo}>Histórico de vendas</Text>
                <Text style={styles.subtitulo}>
                  Consulte as vendas registradas na sua ótica.
                </Text>
              </View>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.filtrosPeriodo}
              contentContainerStyle={styles.conteudoFiltros}
            >
              {periodos.map((itemPeriodo) => {
                const ativo = periodo === itemPeriodo.chave;
                return (
                  <TouchableOpacity
                    key={itemPeriodo.chave}
                    style={[
                      styles.botaoPeriodo,
                      ativo && styles.botaoPeriodoAtivo,
                    ]}
                    onPress={() => setPeriodo(itemPeriodo.chave)}
                    activeOpacity={0.75}
                  >
                    <Text
                      style={[
                        styles.textoPeriodo,
                        ativo && styles.textoPeriodoAtivo,
                      ]}
                    >
                      {itemPeriodo.rotulo}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={styles.buscaDataCard}>
              <View style={styles.buscaDataTopo}>
                <Text style={styles.labelBuscaData}>Buscar vendas por data</Text>
                {buscaData.length > 0 && (
                  <TouchableOpacity
                    onPress={() => setBuscaData("")}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.limparBuscaData}>Limpar busca</Text>
                  </TouchableOpacity>
                )}
              </View>

              <View style={styles.inputBuscaBox}>
                <Ionicons name="calendar-outline" size={17} color="#64748b" />
                <TextInput
                  style={styles.inputBuscaData}
                  placeholder="DD/MM/AAAA"
                  placeholderTextColor="#94a3b8"
                  value={buscaData}
                  onChangeText={(valor) =>
                    setBuscaData(formatarBuscaData(valor))
                  }
                  keyboardType="numeric"
                  maxLength={10}
                />
              </View>
            </View>

            <View style={[styles.gradeAnalise, largo && styles.gradeAnaliseLargo]}>
              <View style={[styles.graficoCard, largo && styles.colunaFlex]}>
                <View style={styles.cardCabecalho}>
                  <View>
                    <Text style={styles.tituloRanking}>
                      Faturamento por período
                    </Text>
                    <Text style={styles.subtituloRanking}>
                      Valores de acordo com o filtro selecionado.
                    </Text>
                  </View>
                  <Ionicons
                    name="trending-up-outline"
                    size={18}
                    color="#64748b"
                  />
                </View>

                <View style={styles.grafico}>
                  <Svg width="100%" height={210} viewBox="0 0 320 210">
                    <Line
                      x1="35"
                      y1="18"
                      x2="35"
                      y2="172"
                      stroke="#e2e8f0"
                      strokeWidth="1"
                    />

                    <Line
                      x1="35"
                      y1="172"
                      x2="305"
                      y2="172"
                      stroke="#e2e8f0"
                      strokeWidth="1"
                    />

                    {dadosGrafico.map((ponto, i) => {
                      const x =
                        35 +
                        (i * 270) / Math.max(dadosGrafico.length - 1, 1);

                      const maximo = Math.max(
                        ...dadosGrafico.map((p) => p.valor),
                        1,
                      );

                      const y = 172 - (ponto.valor / maximo) * 134;

                      const intervalo =
                        periodo === "hoje"
                          ? 4
                          : periodo === "7dias"
                            ? 1
                            : periodo === "mes"
                              ? 5
                              : 1;

                      const mostrarData =
                        i % intervalo === 0 || i === dadosGrafico.length - 1;

                      return (
                        <React.Fragment key={`${ponto.label}-${i}`}>
                          <Circle cx={x} cy={y} r="3" fill={cores.primaria} />

                          {mostrarData && (
                            <SvgText
                              x={x}
                              y={190}
                              fontSize={periodo === "mes" ? 8 : 9}
                              fill="#64748b"
                              textAnchor="middle"
                            >
                              {ponto.label}
                            </SvgText>
                          )}
                        </React.Fragment>
                      );
                    })}

                    <Polyline
                      points={dadosGrafico
                        .map((ponto, i) => {
                          const x =
                            35 +
                            (i * 270) / Math.max(dadosGrafico.length - 1, 1);

                          const maximo = Math.max(
                            ...dadosGrafico.map((p) => p.valor),
                            1,
                          );

                          const y = 172 - (ponto.valor / maximo) * 134;

                          return `${x},${y}`;
                        })
                        .join(" ")}
                      fill="none"
                      stroke={cores.primaria}
                      strokeWidth="2.2"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  </Svg>
                </View>

                <View style={styles.rodapeGrafico}>
                  <Text style={styles.textoAuxiliar}>Total do filtro</Text>
                  <Text style={styles.valorGrafico}>
                    {formatarPreco(faturamento)}
                  </Text>
                </View>
              </View>

              <View style={[styles.ranking, largo && styles.colunaFlex]}>
                <View style={styles.cardCabecalho}>
                  <View>
                    <Text style={styles.tituloRanking}>
                      Produtos mais vendidos
                    </Text>
                    <Text style={styles.subtituloRanking}>
                      Ordenados pela quantidade de unidades vendidas.
                    </Text>
                  </View>
                  <Ionicons name="trophy-outline" size={18} color="#64748b" />
                </View>

                {produtosMaisVendidos.length === 0 ? (
                  <View style={styles.vazioRanking}>
                    <Text style={styles.textoAuxiliar}>
                      Ainda não há produtos vendidos para exibir.
                    </Text>
                  </View>
                ) : (
                  produtosMaisVendidos.slice(0, 5).map((produto, index) => (
                    <View key={produto.produto_id} style={styles.itemRanking}>
                      <View style={styles.posicaoRanking}>
                        <Text style={styles.textoPosicao}>{index + 1}º</Text>
                      </View>

                      <View style={styles.infoRanking}>
                        <Text style={styles.nomeRanking} numberOfLines={1}>
                          {produto.nome}
                        </Text>

                        <Text style={styles.textoAuxiliar}>
                          {produto.quantidade}{" "}
                          {produto.quantidade === 1
                            ? "unidade vendida"
                            : "unidades vendidas"}{" "}
                          · {formatarPreco(produto.faturamento)}
                        </Text>
                      </View>
                    </View>
                  ))
                )}
              </View>
            </View>

            <View style={styles.resumo}>
              <View
                style={[
                  styles.resumoGrade,
                  medio && styles.resumoGradeMedio,
                ]}
              >
                <View
                  style={[
                    styles.indicador,
                    medio && styles.indicadorMetade,
                    largo && styles.indicadorQuarto,
                  ]}
                >
                  <Text style={styles.textoAuxiliar}>Vendas de hoje</Text>
                  <Text style={styles.numeroPequeno}>{vendasHoje.length}</Text>
                </View>

                <View
                  style={[
                    styles.indicador,
                    medio && styles.indicadorMetade,
                    largo && styles.indicadorQuarto,
                  ]}
                >
                  <Text style={styles.textoAuxiliar}>Faturamento de hoje</Text>
                  <Text style={styles.faturamento}>
                    {formatarPreco(faturamentoHoje)}
                  </Text>
                </View>

                <View
                  style={[
                    styles.indicador,
                    medio && styles.indicadorMetade,
                    largo && styles.indicadorQuarto,
                  ]}
                >
                  <Text style={styles.textoAuxiliar}>Faturamento do mês</Text>
                  <Text style={styles.faturamento}>
                    {formatarPreco(faturamentoMes)}
                  </Text>
                </View>

                <View
                  style={[
                    styles.indicador,
                    medio && styles.indicadorMetade,
                    largo && styles.indicadorQuarto,
                  ]}
                >
                  <Text style={styles.textoAuxiliar}>Ticket médio</Text>
                  <Text style={styles.faturamento}>
                    {formatarPreco(ticketMedio)}
                  </Text>
                </View>
              </View>

              <View style={styles.rodapeResumo}>
                <Text style={styles.textoAuxiliar}>
                  Total de vendas registradas:{" "}
                  <Text style={styles.destaqueResumo}>{vendas.length}</Text> ·
                  Faturamento filtrado:{" "}
                  <Text style={styles.destaqueResumo}>
                    {formatarPreco(faturamento)}
                  </Text>
                </Text>
              </View>
            </View>

            <View style={styles.secaoLista}>
              <Text style={styles.tituloLista}>Registros de vendas</Text>
              <Text style={styles.textoAuxiliar}>
                {vendasFiltradas.length}{" "}
                {vendasFiltradas.length === 1 ? "venda" : "vendas"}
              </Text>
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.vazioBox}>
            <Ionicons name="receipt-outline" size={24} color="#94a3b8" />
            <Text style={styles.vazio}>Nenhuma venda registrada ainda.</Text>
          </View>
        }
        renderItem={({ item }) => {
          const menuAberto = vendaSelecionada === item.id;
          const qtdParcelas = item.parcelas ?? item.parcelas_credito ?? null;
          const textoPagamento =
            item.forma_pagamento === "Cartão de crédito" && qtdParcelas
              ? `${item.forma_pagamento} · ${qtdParcelas}x`
              : item.forma_pagamento;

          const cpfFormatado = formatarCpfExibicao(item.cliente_cpf);
          const telefoneFormatado = formatarTelefoneExibicao(
            item.cliente_telefone,
          );
          const temDadosCliente = Boolean(
            item.cliente_nome?.trim() || cpfFormatado || telefoneFormatado,
          );

          return (
            <View style={styles.card}>
              <View style={styles.linha}>
                <Text style={styles.valor}>
                  {formatarPreco(Number(item.valor_total))}
                </Text>

                <View style={styles.acoesVenda}>
                  <View style={styles.badgePagamento}>
                    <Text style={styles.pagamento}>{textoPagamento}</Text>
                  </View>

                  <Pressable
                    onPress={() =>
                      setVendaSelecionada(menuAberto ? null : item.id)
                    }
                    accessibilityRole="button"
                    accessibilityLabel="Opções da venda"
                    style={({ pressed }) => [
                      styles.botaoOpcoes,
                      pressed && { opacity: 0.7 },
                    ]}
                  >
                    <Ionicons
                      name="ellipsis-vertical"
                      size={16}
                      color="#475569"
                    />
                  </Pressable>
                </View>
              </View>

              {temDadosCliente && (
                <View style={styles.clienteBox}>
                  {item.cliente_nome?.trim() ? (
                    <View style={styles.linhaMeta}>
                      <Ionicons
                        name="person-outline"
                        size={14}
                        color="#64748b"
                      />
                      <Text style={styles.clienteNome} numberOfLines={1}>
                        {item.cliente_nome.trim()}
                      </Text>
                    </View>
                  ) : null}

                  {(cpfFormatado || telefoneFormatado) && (
                    <View style={styles.clienteContatoLinha}>
                      {cpfFormatado ? (
                        <Text style={styles.clienteDetalhe}>
                          CPF: {cpfFormatado}
                        </Text>
                      ) : null}
                      {cpfFormatado && telefoneFormatado ? (
                        <Text style={styles.clienteSeparador}>·</Text>
                      ) : null}
                      {telefoneFormatado ? (
                        <Text style={styles.clienteDetalhe}>
                          Tel: {telefoneFormatado}
                        </Text>
                      ) : null}
                    </View>
                  )}
                </View>
              )}

              {menuAberto && (
                <View style={styles.menuVenda}>
                  <TouchableOpacity
                    style={styles.opcaoMenu}
                    onPress={() => {
                      setVendaSelecionada(null);
                      router.push({
                        pathname: "/editar-venda",
                        params: { id: item.id },
                      });
                    }}
                    activeOpacity={0.75}
                  >
                    <Ionicons
                      name="create-outline"
                      size={15}
                      color={cores.primaria}
                    />
                    <Text style={styles.textoEditar}>Editar venda</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.opcaoMenu, styles.opcaoMenuUltima]}
                    onPress={() => setVendaSelecionada(null)}
                    activeOpacity={0.75}
                  >
                    <Ionicons
                      name="trash-outline"
                      size={15}
                      color="#b91c1c"
                    />
                    <Text style={styles.textoExcluir}>Excluir venda</Text>
                  </TouchableOpacity>
                </View>
              )}

              <View style={styles.rodapeCardVenda}>
                <View style={styles.linhaMeta}>
                  <Ionicons name="time-outline" size={14} color="#64748b" />
                  <Text style={styles.data}>
                    {formatarData(item.data_venda || item.created_at)}
                  </Text>
                </View>

                <Text style={styles.identificador}>
                  #{item.id.slice(0, 8)}
                </Text>
              </View>
            </View>
          );
        }}
        ListFooterComponent={
          <View style={styles.rodapeLista}>
            <TouchableOpacity
              style={styles.botaoVoltar}
              onPress={() => router.back()}
              activeOpacity={0.75}
            >
              <Ionicons name="arrow-back" size={16} color="#334155" />
              <Text style={styles.textoBotao}>Voltar ao painel</Text>
            </TouchableOpacity>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: cores.fundo,
  },
  lista: {
    flexGrow: 1,
  },
  blocoTopo: {
    width: "100%",
    maxWidth: 1120,
    alignSelf: "center",
  },
  centralizado: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: cores.fundo,
    padding: 20,
    gap: 10,
  },
  cabecalho: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingBottom: 16,
    marginBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  botaoVoltarTopo: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    alignItems: "center",
    justifyContent: "center",
  },
  titulo: {
    fontSize: 22,
    fontWeight: "700",
    color: "#0f172a",
    letterSpacing: -0.3,
  },
  subtitulo: {
    marginTop: 2,
    color: "#64748b",
    fontSize: 13.5,
    lineHeight: 19,
  },
  filtrosPeriodo: {
    marginBottom: 14,
    flexGrow: 0,
    flexShrink: 0,
  },
  conteudoFiltros: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  botaoPeriodo: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  botaoPeriodoAtivo: {
    backgroundColor: cores.primaria,
    borderColor: cores.primaria,
  },
  textoPeriodo: {
    color: "#334155",
    fontSize: 13,
    fontWeight: "600",
  },
  textoPeriodoAtivo: {
    color: "#ffffff",
  },
  buscaDataCard: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
  },
  buscaDataTopo: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  labelBuscaData: {
    fontSize: 13.5,
    fontWeight: "600",
    color: "#334155",
  },
  inputBuscaBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    paddingLeft: 12,
    paddingRight: 10,
    minHeight: 42,
  },
  inputBuscaData: {
    flex: 1,
    paddingVertical: 10,
    paddingLeft: 10,
    paddingRight: 4,
    fontSize: 14.5,
    color: "#0f172a",
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}),
  },
  limparBuscaData: {
    color: cores.primaria,
    fontSize: 12.5,
    fontWeight: "600",
  },
  gradeAnalise: {
    gap: 14,
    marginBottom: 14,
  },
  gradeAnaliseLargo: {
    flexDirection: "row",
    alignItems: "stretch",
  },
  colunaFlex: {
    flex: 1,
  },
  graficoCard: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    justifyContent: "space-between",
  },
  cardCabecalho: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  grafico: {
    width: "100%",
    marginTop: 12,
    alignItems: "center",
  },
  rodapeGrafico: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 12,
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  valorGrafico: {
    fontSize: 15,
    fontWeight: "700",
    color: "#0f172a",
  },
  ranking: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  tituloRanking: {
    fontSize: 16,
    fontWeight: "700",
    color: "#0f172a",
    letterSpacing: -0.2,
  },
  subtituloRanking: {
    fontSize: 12.5,
    color: "#64748b",
    marginTop: 2,
    lineHeight: 18,
  },
  vazioRanking: {
    paddingVertical: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  itemRanking: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
    gap: 12,
  },
  posicaoRanking: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    alignItems: "center",
    justifyContent: "center",
  },
  textoPosicao: {
    fontSize: 12,
    fontWeight: "700",
    color: "#334155",
  },
  infoRanking: {
    flex: 1,
    minWidth: 0,
  },
  nomeRanking: {
    fontSize: 14.5,
    fontWeight: "600",
    color: "#0f172a",
    marginBottom: 2,
  },
  resumo: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 14,
  },
  resumoGrade: {
    gap: 12,
  },
  resumoGradeMedio: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  indicador: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    padding: 12,
  },
  indicadorMetade: {
    width: "48.8%",
  },
  indicadorQuarto: {
    flex: 1,
    minWidth: 180,
  },
  numeroPequeno: {
    fontSize: 20,
    fontWeight: "700",
    color: "#0f172a",
    marginTop: 4,
  },
  faturamento: {
    fontSize: 18,
    fontWeight: "700",
    color: "#047857",
    marginTop: 4,
  },
  rodapeResumo: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  destaqueResumo: {
    color: "#0f172a",
    fontWeight: "600",
  },
  secaoLista: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    marginTop: 8,
    marginBottom: 10,
  },
  tituloLista: {
    fontSize: 17,
    fontWeight: "700",
    color: "#0f172a",
    letterSpacing: -0.2,
  },
  vazioBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 36,
    gap: 8,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  vazio: {
    textAlign: "center",
    color: "#64748b",
    fontSize: 14,
  },
  card: {
    width: "100%",
    maxWidth: 1120,
    alignSelf: "center",
    backgroundColor: "#ffffff",
    padding: 16,
    borderRadius: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  linha: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  valor: {
    fontSize: 17,
    fontWeight: "700",
    color: "#0f172a",
    letterSpacing: -0.2,
  },
  acoesVenda: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  badgePagamento: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  pagamento: {
    fontSize: 12,
    fontWeight: "600",
    color: "#334155",
  },
  botaoOpcoes: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  clienteBox: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    gap: 4,
  },
  clienteNome: {
    fontSize: 13.5,
    fontWeight: "600",
    color: "#0f172a",
    flexShrink: 1,
  },
  clienteContatoLinha: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
    paddingLeft: 19,
  },
  clienteDetalhe: {
    fontSize: 12.5,
    color: "#64748b",
  },
  clienteSeparador: {
    fontSize: 12.5,
    color: "#94a3b8",
  },
  menuVenda: {
    marginTop: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    backgroundColor: "#ffffff",
    overflow: "hidden",
  },
  opcaoMenu: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  opcaoMenuUltima: {
    borderBottomWidth: 0,
  },
  textoEditar: {
    fontSize: 13,
    fontWeight: "600",
    color: cores.primaria,
  },
  textoExcluir: {
    fontSize: 13,
    fontWeight: "600",
    color: "#b91c1c",
  },
  rodapeCardVenda: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    gap: 8,
  },
  linhaMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    flexShrink: 1,
  },
  data: {
    fontSize: 12.5,
    color: "#64748b",
  },
  identificador: {
    fontSize: 12,
    color: "#94a3b8",
    fontWeight: "500",
  },
  textoAuxiliar: {
    fontSize: 12.5,
    color: "#64748b",
  },
  rodapeLista: {
    width: "100%",
    maxWidth: 1120,
    alignSelf: "center",
    marginTop: 8,
  },
  botaoVoltar: {
    flexDirection: "row",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    minHeight: 44,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  textoBotao: {
    color: "#334155",
    fontWeight: "600",
    fontSize: 14,
  },
});