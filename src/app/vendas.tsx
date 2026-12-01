import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { DataVenda } from "../DataVenda";
import { supabase } from "../supabase";
import { cores } from "../tema";

type Produto = {
  id: string;
  nome: string;
  preco: number;
  estoque: number;
  ativo: boolean;
};

type TipoAlerta = "sucesso" | "erro" | "aviso";

type EstadoAlerta = {
  visivel: boolean;
  tipo: TipoAlerta;
  titulo: string;
  mensagem: string;
};

const FORMAS_PAGAMENTO: {
  label: string;
  icone: keyof typeof Ionicons.glyphMap;
}[] = [
  { label: "PIX", icone: "qr-code-outline" },
  { label: "Dinheiro", icone: "cash-outline" },
  { label: "Cartão de crédito", icone: "card-outline" },
  { label: "Cartão de débito", icone: "card-outline" },
];

const OPCOES_PARCELAS = Array.from({ length: 12 }, (_, i) => i + 1);

const ESTILO_ALERTA: Record<
  TipoAlerta,
  { icone: keyof typeof Ionicons.glyphMap; cor: string; fundo: string }
> = {
  sucesso: {
    icone: "checkmark-circle-outline",
    cor: "#047857",
    fundo: "#ecfdf5",
  },
  erro: {
    icone: "alert-circle-outline",
    cor: "#b91c1c",
    fundo: "#fef2f2",
  },
  aviso: {
    icone: "warning-outline",
    cor: "#b45309",
    fundo: "#fffbeb",
  },
};

function mensagemDoErro(erro: unknown, padrao: string) {
  const mensagem = (erro as { message?: string } | null)?.message;
  return mensagem || padrao;
}

function formatarCpf(valor: string) {
  const digitos = valor.replace(/\D/g, "").slice(0, 11);
  if (digitos.length <= 3) return digitos;
  if (digitos.length <= 6) {
    return `${digitos.slice(0, 3)}.${digitos.slice(3)}`;
  }
  if (digitos.length <= 9) {
    return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6)}`;
  }
  return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-${digitos.slice(9)}`;
}

function formatarTelefone(valor: string) {
  const digitos = valor.replace(/\D/g, "").slice(0, 11);
  if (digitos.length === 0) return "";
  if (digitos.length <= 2) return `(${digitos}`;
  if (digitos.length <= 6) {
    return `(${digitos.slice(0, 2)}) ${digitos.slice(2)}`;
  }
  if (digitos.length <= 10) {
    return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
  }
  return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`;
}

export default function Vendas() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const largo = width >= 900;
  const medio = width >= 600;

  const [oticaId, setOticaId] = useState<string | null>(null);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [quantidades, setQuantidades] = useState<Record<string, string>>({});
  const [formaPagamento, setFormaPagamento] = useState("PIX");
  const [parcelas, setParcelas] = useState<number>(1);
  const [clienteNome, setClienteNome] = useState("");
  const [clienteCpf, setClienteCpf] = useState("");
  const [clienteTelefone, setClienteTelefone] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [buscaProduto, setBuscaProduto] = useState("");
  const [dataVenda, setDataVenda] = useState(new Date());
  const [alerta, setAlerta] = useState<EstadoAlerta>({
    visivel: false,
    tipo: "aviso",
    titulo: "",
    mensagem: "",
  });

  const ehCredito = formaPagamento === "Cartão de crédito";

  function mostrarAlerta(tipo: TipoAlerta, titulo: string, mensagem = "") {
    setAlerta({
      visivel: true,
      tipo,
      titulo,
      mensagem,
    });
  }

  function fecharAlerta() {
    setAlerta((anterior) => ({ ...anterior, visivel: false }));
  }

  function selecionarFormaPagamento(forma: string) {
    setFormaPagamento(forma);
    if (forma !== "Cartão de crédito") {
      setParcelas(1);
    }
  }

  useEffect(() => {
    const channel = supabase
      .channel("estoque-produtos")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "produtos" },
        () => carregarProdutos(true),
      )
      .subscribe();

    carregarProdutos();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  async function carregarProdutos(silencioso = false) {
    try {
      if (!silencioso) setCarregando(true);

      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError || !authData.user) {
        mostrarAlerta("aviso", "Sessão expirada", "Faça login novamente.");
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
        mostrarAlerta(
          "aviso",
          "Acesso bloqueado",
          "Usuário inativo ou sem ótica.",
        );
        return;
      }

      setOticaId(perfil.otica_id);

      const { data, error } = await supabase
        .from("produtos")
        .select("id, nome, preco, estoque, ativo")
        .eq("otica_id", perfil.otica_id)
        .eq("ativo", true)
        .order("nome");

      if (error) throw error;

      setProdutos((data ?? []) as Produto[]);
    } catch (erro) {
      mostrarAlerta(
        "erro",
        "Erro",
        mensagemDoErro(erro, "Não foi possível carregar os produtos."),
      );
    } finally {
      setCarregando(false);
    }
  }

  function alterarQuantidade(id: string, valor: string) {
    setQuantidades((anterior) => ({
      ...anterior,
      [id]: valor.replace(/[^0-9]/g, ""),
    }));
  }

  function formatarPreco(valor: number) {
    return valor.toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });
  }

  const itensSelecionados = produtos
    .map((produto) => ({
      produto,
      quantidade: Number(quantidades[produto.id] || 0),
    }))
    .filter((item) => item.quantidade > 0);

  const total = itensSelecionados.reduce(
    (soma, item) => soma + Number(item.produto.preco) * item.quantidade,
    0,
  );

  const totalUnidades = itensSelecionados.reduce(
    (soma, item) => soma + item.quantidade,
    0,
  );

  const valorParcela = ehCredito && parcelas > 0 ? total / parcelas : total;

  async function registrarVenda() {
    if (salvando) return;

    if (itensSelecionados.length === 0) {
      mostrarAlerta("aviso", "Atenção", "Selecione pelo menos um produto.");
      return;
    }

    const itemSemEstoque = itensSelecionados.find(
      (item) => item.quantidade > item.produto.estoque,
    );

    if (itemSemEstoque) {
      mostrarAlerta(
        "aviso",
        "Estoque insuficiente",
        `O produto "${itemSemEstoque.produto.nome}" tem apenas ${itemSemEstoque.produto.estoque} unidade(s).`,
      );
      return;
    }

    const cpfLimpo = clienteCpf.replace(/\D/g, "");
    if (cpfLimpo.length > 0 && cpfLimpo.length !== 11) {
      mostrarAlerta("aviso", "CPF incompleto", "Informe os 11 dígitos do CPF.");
      return;
    }

    const telefoneLimpo = clienteTelefone.replace(/\D/g, "");
    if (
      telefoneLimpo.length > 0 &&
      telefoneLimpo.length !== 10 &&
      telefoneLimpo.length !== 11
    ) {
      mostrarAlerta(
        "aviso",
        "Telefone incompleto",
        "Informe o DDD e o número de telefone.",
      );
      return;
    }

    const agora = new Date();
    const fimDeHoje = new Date(
      agora.getFullYear(),
      agora.getMonth(),
      agora.getDate(),
      23,
      59,
      59,
    );

    if (dataVenda > fimDeHoje) {
      mostrarAlerta(
        "aviso",
        "Atenção",
        "A data da venda não pode ser futura.",
      );
      return;
    }

    // dia escolhido + hora atual (o histórico usa a hora no gráfico)
    const dataComHora = new Date(
      dataVenda.getFullYear(),
      dataVenda.getMonth(),
      dataVenda.getDate(),
      agora.getHours(),
      agora.getMinutes(),
      agora.getSeconds(),
    );

    try {
      setSalvando(true);

      const { error } = await supabase.rpc("registrar_venda", {
        p_itens: itensSelecionados.map((item) => ({
          produto_id: item.produto.id,
          quantidade: item.quantidade,
        })),
        p_forma_pagamento: formaPagamento,
        p_data_venda: dataComHora.toISOString(),
      });

      if (error) throw error;

      const dadosClienteEPagamento = {
        cliente_nome: clienteNome.trim() || null,
        cliente_cpf: cpfLimpo || null,
        cliente_telefone: telefoneLimpo || null,
        parcelas: ehCredito ? parcelas : 1,
      };

      if (oticaId) {
        const { data: vendaCriada } = await supabase
          .from("vendas")
          .select("id")
          .eq("otica_id", oticaId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (vendaCriada?.id) {
          const { error: erroUpdate } = await supabase
            .from("vendas")
            .update(dadosClienteEPagamento)
            .eq("id", vendaCriada.id)
            .eq("otica_id", oticaId);

          if (erroUpdate) {
            throw erroUpdate;
          }
        }
      }

      const totalRegistrado = total;
      const formaRegistrada = ehCredito
        ? `${formaPagamento} (${parcelas}x)`
        : formaPagamento;
      const unidadesRegistradas = totalUnidades;
      const nomeRegistrado = clienteNome.trim();

      setQuantidades({});
      setBuscaProduto("");
      setDataVenda(new Date());
      setClienteNome("");
      setClienteCpf("");
      setClienteTelefone("");
      setParcelas(1);
      await carregarProdutos(true);

      const linhaCliente = nomeRegistrado
        ? `Cliente: ${nomeRegistrado}\n`
        : "";

      mostrarAlerta(
        "sucesso",
        "Venda registrada",
        `${linhaCliente}Total de ${formatarPreco(totalRegistrado)} em ${formaRegistrada} (${unidadesRegistradas} ${unidadesRegistradas === 1 ? "unidade" : "unidades"}).`,
      );
    } catch (erro) {
      mostrarAlerta(
        "erro",
        "Erro ao registrar venda",
        mensagemDoErro(erro, "Não foi possível registrar a venda."),
      );
    } finally {
      setSalvando(false);
    }
  }

  if (carregando) {
    return (
      <View style={styles.centralizado}>
        <ActivityIndicator size="small" color={cores.primaria} />
        <Text style={styles.textoCarregando}>Carregando produtos...</Text>
      </View>
    );
  }

  const produtosFiltrados = produtos.filter((produto) =>
    produto.nome.toLowerCase().includes(buscaProduto.trim().toLowerCase()),
  );

  const voltar = () =>
    router.canGoBack() ? router.back() : router.replace("/dashboard");

  const visualAlerta = ESTILO_ALERTA[alerta.tipo];

  return (
    <View style={styles.container}>
      <View
        style={[
          styles.conteudo,
          { paddingHorizontal: largo ? 32 : 18 },
          largo && styles.conteudoLargo,
        ]}
      >
        {/* Coluna principal: cabeçalho + busca + lista de produtos */}
        <View style={[styles.colunaProdutos, largo && styles.colunaProdutosLargo]}>
          <View style={styles.cabecalho}>
            <Pressable
              onPress={voltar}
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
              <Text style={styles.titulo}>Registrar venda</Text>
              <Text style={styles.subtitulo}>
                Selecione os produtos e informe as quantidades.
              </Text>
            </View>
          </View>

          <View style={styles.barraBusca}>
            <Ionicons name="search-outline" size={18} color="#64748b" />
            <TextInput
              style={styles.campoBusca}
              placeholder="Buscar produto pelo nome..."
              placeholderTextColor="#94a3b8"
              value={buscaProduto}
              onChangeText={setBuscaProduto}
              autoCapitalize="none"
              clearButtonMode="while-editing"
            />
            {buscaProduto.length > 0 && (
              <Pressable
                onPress={() => setBuscaProduto("")}
                accessibilityRole="button"
                accessibilityLabel="Limpar busca"
                hitSlop={8}
              >
                <Ionicons name="close-circle" size={17} color="#94a3b8" />
              </Pressable>
            )}
          </View>

          <FlatList
            style={{ flex: 1 }}
            data={produtosFiltrados}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.lista}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              <View style={styles.vazioBox}>
                <Ionicons name="cube-outline" size={24} color="#94a3b8" />
                <Text style={styles.vazio}>Nenhum produto encontrado.</Text>
              </View>
            }
            renderItem={({ item }) => {
              const qtdAtual = Number(quantidades[item.id] || 0);
              const selecionado = qtdAtual > 0;
              const semEstoque = item.estoque === 0;

              return (
                <View
                  style={[
                    styles.card,
                    selecionado && styles.cardSelecionado,
                    semEstoque && styles.cardSemEstoque,
                  ]}
                >
                  <View style={styles.infoProduto}>
                    <Text style={styles.nomeProduto} numberOfLines={2}>
                      {item.nome}
                    </Text>
                    <Text style={styles.preco}>
                      {formatarPreco(Number(item.preco))}
                    </Text>
                    <View style={styles.linhaEstoque}>
                      <Ionicons
                        name="cube-outline"
                        size={14}
                        color={semEstoque ? "#b91c1c" : "#64748b"}
                      />
                      <Text
                        style={[
                          styles.estoque,
                          semEstoque && styles.estoqueZerado,
                        ]}
                      >
                        {semEstoque
                          ? "Sem estoque"
                          : `Estoque: ${item.estoque}`}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.quantidadeContainer}>
                    <Text style={styles.label}>Quantidade</Text>
                    <TextInput
                      style={[
                        styles.inputQuantidade,
                        selecionado && styles.inputQuantidadeAtivo,
                      ]}
                      value={quantidades[item.id] ?? ""}
                      onChangeText={(valor) => alterarQuantidade(item.id, valor)}
                      keyboardType="number-pad"
                      placeholder="0"
                      placeholderTextColor="#94a3b8"
                      editable={!semEstoque}
                    />
                  </View>
                </View>
              );
            }}
          />
        </View>

        {/* Painel lateral (desktop) ou rodapé (mobile/tablet) */}
        <ScrollView
          style={[styles.rodape, largo && styles.rodapeLargo]}
          contentContainerStyle={styles.rodapeConteudo}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.secaoBloco}>
            <Text style={styles.labelPagamento}>Dados do cliente</Text>

            <View style={styles.campoGrupo}>
              <Text style={styles.campoRotulo}>Nome do cliente</Text>
              <View style={styles.campoInputBox}>
                <Ionicons name="person-outline" size={15} color="#64748b" />
                <TextInput
                  style={styles.campoTextoInput}
                  placeholder="Nome completo"
                  placeholderTextColor="#94a3b8"
                  value={clienteNome}
                  onChangeText={setClienteNome}
                  autoCapitalize="words"
                />
              </View>
            </View>

            <View style={styles.linhaDupla}>
              <View style={[styles.campoGrupo, { flex: 1, marginBottom: 0 }]}>
                <Text style={styles.campoRotulo}>CPF</Text>
                <View style={styles.campoInputBox}>
                  <TextInput
                    style={styles.campoTextoInput}
                    placeholder="000.000.000-00"
                    placeholderTextColor="#94a3b8"
                    value={clienteCpf}
                    onChangeText={(valor) => setClienteCpf(formatarCpf(valor))}
                    keyboardType="number-pad"
                  />
                </View>
              </View>

              <View style={[styles.campoGrupo, { flex: 1, marginBottom: 0 }]}>
                <Text style={styles.campoRotulo}>Telefone</Text>
                <View style={styles.campoInputBox}>
                  <TextInput
                    style={styles.campoTextoInput}
                    placeholder="(00) 00000-0000"
                    placeholderTextColor="#94a3b8"
                    value={clienteTelefone}
                    onChangeText={(valor) =>
                      setClienteTelefone(formatarTelefone(valor))
                    }
                    keyboardType="phone-pad"
                  />
                </View>
              </View>
            </View>
          </View>

          <View style={styles.secaoBloco}>
            <DataVenda value={dataVenda} onChange={setDataVenda} />
          </View>

          <View style={styles.secaoBloco}>
            <Text style={styles.labelPagamento}>Forma de pagamento</Text>
            <View style={[styles.pagamentos, medio && styles.pagamentosMedio]}>
              {FORMAS_PAGAMENTO.map((forma) => {
                const ativa = formaPagamento === forma.label;
                return (
                  <TouchableOpacity
                    key={forma.label}
                    style={[
                      styles.opcaoPagamento,
                      medio && styles.opcaoPagamentoMetade,
                      largo && styles.opcaoPagamentoCheia,
                      ativa && styles.opcaoSelecionada,
                    ]}
                    onPress={() => selecionarFormaPagamento(forma.label)}
                    activeOpacity={0.75}
                  >
                    <Ionicons
                      name={forma.icone}
                      size={15}
                      color={ativa ? cores.primaria : "#475569"}
                    />
                    <Text
                      style={[
                        styles.textoOpcao,
                        ativa && styles.textoSelecionado,
                      ]}
                      numberOfLines={1}
                    >
                      {forma.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {ehCredito && (
              <View style={styles.parcelasBox}>
                <View style={styles.parcelasTopo}>
                  <Text style={styles.parcelasTitulo}>Parcelas</Text>
                  <Text style={styles.parcelasResumo}>
                    {parcelas}x de {formatarPreco(valorParcela)}
                  </Text>
                </View>

                <View style={styles.parcelasGrade}>
                  {OPCOES_PARCELAS.map((numParcela) => {
                    const selecionada = parcelas === numParcela;
                    return (
                      <TouchableOpacity
                        key={numParcela}
                        style={[
                          styles.parcelaChip,
                          selecionada && styles.parcelaChipAtiva,
                        ]}
                        onPress={() => setParcelas(numParcela)}
                        activeOpacity={0.75}
                      >
                        <Text
                          style={[
                            styles.parcelaChipTexto,
                            selecionada && styles.parcelaChipTextoAtivo,
                          ]}
                        >
                          {numParcela}x
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}
          </View>

          <View style={styles.resumo}>
            <Text style={styles.textoTotal}>Total da venda</Text>
            <Text
              style={styles.valorTotal}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatarPreco(total)}
            </Text>
            <Text style={styles.resumoItens}>
              {itensSelecionados.length}{" "}
              {itensSelecionados.length === 1 ? "produto" : "produtos"} ·{" "}
              {totalUnidades}{" "}
              {totalUnidades === 1 ? "unidade" : "unidades"}
              {ehCredito ? ` · ${parcelas}x no crédito` : ""}
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.botaoRegistrar, salvando && { opacity: 0.65 }]}
            onPress={registrarVenda}
            disabled={salvando}
            activeOpacity={0.75}
          >
            {salvando ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <>
                <Ionicons
                  name="checkmark-circle-outline"
                  size={18}
                  color="#ffffff"
                />
                <Text style={styles.textoBotao}>Registrar venda</Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.botaoVoltar}
            onPress={voltar}
            activeOpacity={0.75}
          >
            <Text style={styles.textoVoltar}>Voltar</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {/* Modal de aviso personalizado */}
      <Modal
        visible={alerta.visivel}
        transparent
        animationType="fade"
        onRequestClose={fecharAlerta}
      >
        <Pressable style={styles.modalFundo} onPress={fecharAlerta}>
          <Pressable
            style={styles.modalCard}
            onPress={(e) => e.stopPropagation()}
          >
            <View
              style={[
                styles.modalIconeBox,
                { backgroundColor: visualAlerta.fundo },
              ]}
            >
              <Ionicons
                name={visualAlerta.icone}
                size={22}
                color={visualAlerta.cor}
              />
            </View>

            <Text style={styles.modalTitulo}>{alerta.titulo}</Text>

            {alerta.mensagem ? (
              <Text style={styles.modalMensagem}>{alerta.mensagem}</Text>
            ) : null}

            <TouchableOpacity
              style={styles.modalBotao}
              onPress={fecharAlerta}
              activeOpacity={0.8}
            >
              <Text style={styles.modalBotaoTexto}>Entendi</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: cores.fundo,
    alignItems: "center",
  },
  conteudo: {
    flex: 1,
    width: "100%",
    maxWidth: 1120,
    paddingTop: 18,
  },
  conteudoLargo: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 20,
  },
  colunaProdutos: {
    flex: 1,
    minWidth: 0,
  },
  colunaProdutosLargo: {
    height: "100%",
  },
  centralizado: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: cores.fundo,
    gap: 10,
  },
  textoCarregando: {
    color: "#64748b",
    fontSize: 14,
  },
  cabecalho: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  botaoVoltarTopo: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    alignItems: "center",
    justifyContent: "center",
  },
  titulo: {
    fontSize: 21,
    fontWeight: "700",
    color: "#0f172a",
    letterSpacing: -0.3,
  },
  subtitulo: {
    marginTop: 1,
    fontSize: 13,
    color: "#64748b",
  },
  barraBusca: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    paddingHorizontal: 12,
    gap: 10,
    marginBottom: 10,
  },
  campoBusca: {
    flex: 1,
    paddingVertical: 9,
    paddingLeft: 2,
    paddingRight: 4,
    fontSize: 14,
    color: "#0f172a",
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}),
  },
  lista: {
    paddingBottom: 16,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
    backgroundColor: "#ffffff",
    padding: 13,
    borderRadius: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  cardSelecionado: {
    borderColor: cores.primaria,
    backgroundColor: "#fafcff",
  },
  cardSemEstoque: {
    opacity: 0.6,
  },
  infoProduto: {
    flex: 1,
    minWidth: 0,
    paddingRight: 12,
  },
  nomeProduto: {
    fontSize: 15,
    fontWeight: "700",
    color: "#0f172a",
    letterSpacing: -0.2,
  },
  preco: {
    marginTop: 3,
    fontSize: 14.5,
    fontWeight: "700",
    color: "#0f172a",
  },
  linhaEstoque: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 5,
  },
  estoque: {
    fontSize: 12,
    color: "#64748b",
    fontWeight: "500",
  },
  estoqueZerado: {
    color: "#b91c1c",
  },
  quantidadeContainer: {
    width: 88,
    flexShrink: 0,
    alignItems: "center",
  },
  label: {
    fontSize: 11.5,
    fontWeight: "500",
    color: "#64748b",
    marginBottom: 4,
  },
  inputQuantidade: {
    width: "100%",
    minHeight: 38,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 15,
    fontWeight: "600",
    textAlign: "center",
    color: "#0f172a",
    backgroundColor: "#ffffff",
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}),
  },
  inputQuantidadeAtivo: {
    borderColor: cores.primaria,
    backgroundColor: "#f8fafc",
  },
  rodape: {
    flexGrow: 0,
    flexShrink: 1,
    maxHeight: "48%",
    backgroundColor: "#ffffff",
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
    marginHorizontal: -18,
    paddingHorizontal: 18,
  },
  rodapeLargo: {
    width: 380,
    maxHeight: "100%",
    marginHorizontal: 0,
    paddingHorizontal: 0,
    backgroundColor: "transparent",
    borderTopWidth: 0,
  },
  rodapeConteudo: {
    paddingTop: 2,
    paddingBottom: 20,
    gap: 10,
  },
  secaoBloco: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    padding: 12,
  },
  linhaDupla: {
    flexDirection: "row",
    gap: 8,
  },
  campoGrupo: {
    marginBottom: 8,
  },
  campoRotulo: {
    fontSize: 11.5,
    fontWeight: "500",
    color: "#64748b",
    marginBottom: 4,
  },
  campoInputBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    minHeight: 36,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 9,
    paddingHorizontal: 9,
    backgroundColor: "#ffffff",
  },
  campoTextoInput: {
    flex: 1,
    fontSize: 13,
    color: "#0f172a",
    paddingVertical: 6,
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}),
  },
  labelPagamento: {
    fontSize: 13,
    fontWeight: "600",
    color: "#334155",
    marginBottom: 8,
  },
  pagamentos: {
    gap: 6,
  },
  pagamentosMedio: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  opcaoPagamento: {
    flexDirection: "row",
    minHeight: 34,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  opcaoPagamentoMetade: {
    width: "48.8%",
  },
  opcaoPagamentoCheia: {
    width: "48.8%",
  },
  opcaoSelecionada: {
    backgroundColor: "#f8fafc",
    borderColor: cores.primaria,
  },
  textoOpcao: {
    color: "#475569",
    fontSize: 12.5,
    fontWeight: "500",
  },
  textoSelecionado: {
    color: "#0f172a",
    fontWeight: "600",
  },
  parcelasBox: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  parcelasTopo: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
    gap: 8,
  },
  parcelasTitulo: {
    fontSize: 12,
    fontWeight: "600",
    color: "#334155",
  },
  parcelasResumo: {
    fontSize: 11.5,
    fontWeight: "600",
    color: cores.primaria,
  },
  parcelasGrade: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 5,
  },
  parcelaChip: {
    width: "15.2%",
    minHeight: 28,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  parcelaChipAtiva: {
    borderColor: cores.primaria,
    backgroundColor: "#f8fafc",
  },
  parcelaChipTexto: {
    fontSize: 11.5,
    fontWeight: "500",
    color: "#475569",
  },
  parcelaChipTextoAtivo: {
    color: "#0f172a",
    fontWeight: "700",
  },
  resumo: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: "#ffffff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  textoTotal: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "500",
  },
  valorTotal: {
    marginTop: 2,
    fontSize: 24,
    fontWeight: "700",
    color: "#0f172a",
    letterSpacing: -0.4,
  },
  resumoItens: {
    marginTop: 4,
    color: "#64748b",
    fontSize: 12,
    fontWeight: "500",
  },
  botaoRegistrar: {
    flexDirection: "row",
    minHeight: 42,
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    backgroundColor: cores.primaria,
    borderRadius: 10,
  },
  textoBotao: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "600",
  },
  botaoVoltar: {
    minHeight: 38,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  textoVoltar: {
    color: "#334155",
    fontSize: 13,
    fontWeight: "600",
  },
  vazioBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 36,
    gap: 8,
  },
  vazio: {
    textAlign: "center",
    color: "#64748b",
    fontSize: 14,
  },
  modalFundo: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.35)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 380,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 22,
    alignItems: "center",
  },
  modalIconeBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  modalTitulo: {
    fontSize: 17,
    fontWeight: "700",
    color: "#0f172a",
    textAlign: "center",
    letterSpacing: -0.2,
  },
  modalMensagem: {
    marginTop: 6,
    fontSize: 13.5,
    lineHeight: 20,
    color: "#64748b",
    textAlign: "center",
  },
  modalBotao: {
    marginTop: 18,
    width: "100%",
    minHeight: 42,
    borderRadius: 10,
    backgroundColor: cores.primaria,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  modalBotaoTexto: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "600",
  },
});