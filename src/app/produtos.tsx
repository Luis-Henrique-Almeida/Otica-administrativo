import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { supabase } from "../supabase";
import { cores } from "../tema";

type Produto = {
  id: string;
  nome: string;
  preco: number;
  estoque: number;
  ativo: boolean;
  limite_estoque_baixo: number;
};

export default function Produtos() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const largo = width >= 900;
  const medio = width >= 600;
  const colunas = largo ? 3 : medio ? 2 : 1;

  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState("");

  async function alterarStatusProduto(item: Produto) {
    const { data: authData, error: authError } = await supabase.auth.getUser();

    if (authError || !authData.user) {
      Alert.alert("Sessão encerrada", "Faça login novamente.");
      router.replace("/");
      return;
    }

    const { data: perfil, error: perfilError } = await supabase
      .from("usuarios")
      .select("otica_id, ativo")
      .eq("id", authData.user.id)
      .single();

    if (perfilError || !perfil || !perfil.ativo || !perfil.otica_id) {
      Alert.alert("Erro", "Não foi possível validar sua ótica.");
      return;
    }

    const novoStatus = !item.ativo;

    Alert.alert(
      novoStatus ? "Reativar produto" : "Desativar produto",
      `Deseja realmente ${novoStatus ? "reativar" : "desativar"} "${item.nome}"?`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Confirmar",
          onPress: async () => {
            const { data: atualizado, error } = await supabase
              .from("produtos")
              .update({ ativo: novoStatus })
              .eq("id", item.id)
              .eq("otica_id", perfil.otica_id)
              .select("id")
              .maybeSingle();

            if (error) {
              Alert.alert("Erro ao alterar status", error.message);
              return;
            }

            if (!atualizado) {
              Alert.alert(
                "Não foi possível alterar",
                "O produto não foi encontrado ou você não tem permissão.",
              );
              return;
            }

            await carregarProdutos();
            Alert.alert(
              "Sucesso",
              `Produto ${novoStatus ? "reativado" : "desativado"}!`,
            );
          },
        },
      ],
    );
  }

  async function carregarProdutos() {
    try {
      setCarregando(true);

      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError || !authData.user) {
        router.replace("/");
        return;
      }

      const { data: perfil, error: perfilError } = await supabase
        .from("usuarios")
        .select("otica_id, ativo")
        .eq("id", authData.user.id)
        .single();

      if (perfilError || !perfil || !perfil.ativo || !perfil.otica_id) {
        Alert.alert("Erro", "Não foi possível identificar sua ótica.");
        return;
      }

      const { data, error } = await supabase
        .from("produtos")
        .select("id, nome, preco, estoque, ativo, limite_estoque_baixo")
        .eq("otica_id", perfil.otica_id)
        .order("nome");

      if (error) {
        Alert.alert("Erro ao carregar produto", error.message);
        return;
      }

      setProdutos(data ?? []);
    } catch (erro) {
      Alert.alert("Erro", String(erro));
    } finally {
      setCarregando(false);
    }
  }

  useFocusEffect(
    useCallback(() => {
      carregarProdutos();
    }, []),
  );

  function formatarPreco(valor: number) {
    return valor.toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });
  }

  const produtosFiltrados = produtos.filter((produto) =>
    produto.nome.toLowerCase().includes(busca.trim().toLowerCase()),
  );

  function renderizarProduto({ item }: { item: Produto }) {
    const esgotado = item.estoque === 0;
    const estoqueBaixo =
      !esgotado && item.estoque <= (item.limite_estoque_baixo ?? 5);

    const estadoEstoque = esgotado
      ? {
          rotulo: "Esgotado",
          corTexto: "#b91c1c",
          corFundo: "#fef2f2",
          icone: "close-circle-outline" as const,
        }
      : estoqueBaixo
        ? {
            rotulo: "Estoque baixo",
            corTexto: "#b45309",
            corFundo: "#fffbeb",
            icone: "warning-outline" as const,
          }
        : {
            rotulo: "Em estoque",
            corTexto: "#047857",
            corFundo: "#ecfdf5",
            icone: "checkmark-circle-outline" as const,
          };

    return (
      <View
        style={[
          styles.produto,
          colunas > 1 && { flex: 1, maxWidth: colunas === 3 ? "33.33%" : "50%" },
        ]}
      >
        <View style={styles.cardInterno}>
          <View style={styles.topoCard}>
            <View style={styles.tituloGrupo}>
              <Text style={styles.nome} numberOfLines={2}>
                {item.nome}
              </Text>
              <Text style={styles.preco}>
                {formatarPreco(Number(item.preco))}
              </Text>
            </View>

            <View
              style={[
                styles.status,
                { backgroundColor: item.ativo ? "#ecfdf5" : "#fef2f2" },
              ]}
            >
              <Text
                style={[
                  styles.statusTexto,
                  { color: item.ativo ? "#047857" : "#b91c1c" },
                ]}
              >
                {item.ativo ? "Ativo" : "Inativo"}
              </Text>
            </View>
          </View>

          <View style={styles.detalhesEstoque}>
            <View style={styles.linhaEstoque}>
              <Ionicons name="cube-outline" size={15} color="#64748b" />
              <Text style={styles.estoque}>
                {item.estoque} {item.estoque === 1 ? "unidade" : "unidades"}
              </Text>
            </View>

            <View
              style={[
                styles.alertaEstoque,
                { backgroundColor: estadoEstoque.corFundo },
              ]}
            >
              <Ionicons
                name={estadoEstoque.icone}
                size={13}
                color={estadoEstoque.corTexto}
              />
              <Text
                style={[styles.alertaTexto, { color: estadoEstoque.corTexto }]}
              >
                {estadoEstoque.rotulo}
              </Text>
            </View>
          </View>

          <View style={styles.rodapeCard}>
            <TouchableOpacity
              style={styles.botaoEditar}
              onPress={() =>
                router.push({
                  pathname: "/editar-produto",
                  params: { id: item.id },
                })
              }
              activeOpacity={0.75}
            >
              <Ionicons name="create-outline" size={16} color="#0f172a" />
              <Text style={styles.botaoEditarTexto}>Editar produto</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View
        style={[
          styles.conteudo,
          { paddingHorizontal: largo ? 32 : 18 },
        ]}
      >
        <View style={[styles.cabecalho, medio && styles.cabecalhoLargo]}>
          <View style={styles.cabecalhoEsquerda}>
            <Pressable
              onPress={() => router.back()}
              accessibilityRole="button"
              accessibilityLabel="Voltar"
              style={({ pressed }) => [
                styles.botaoVoltar,
                pressed && { opacity: 0.7 },
              ]}
            >
              <Ionicons name="arrow-back" size={18} color="#334155" />
            </Pressable>

            <View style={{ flex: 1 }}>
              <Text style={styles.titulo}>Produtos e estoque</Text>
              <Text style={styles.subtitulo}>
                Produtos cadastrados na sua ótica
              </Text>
            </View>
          </View>

          <View style={[styles.acoes, medio && styles.acoesLargo]}>
            <TouchableOpacity
              style={styles.botaoNovo}
              onPress={() => router.push("/cadastro-produto")}
              activeOpacity={0.75}
            >
              <Ionicons name="add" size={18} color="#ffffff" />
              <Text style={styles.botaoNovoTexto}>Novo produto</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.botao}
              onPress={carregarProdutos}
              disabled={carregando}
              activeOpacity={0.75}
            >
              <Ionicons name="refresh-outline" size={16} color="#334155" />
              <Text style={styles.botaoTexto}>Atualizar</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.barraBusca}>
          <Ionicons name="search-outline" size={18} color="#64748b" />
          <TextInput
            style={styles.campoBusca}
            placeholder="Buscar produto pelo nome..."
            placeholderTextColor="#94a3b8"
            value={busca}
            onChangeText={setBusca}
            autoCapitalize="none"
            clearButtonMode="while-editing"
          />
          {busca.length > 0 && (
            <Pressable
              onPress={() => setBusca("")}
              accessibilityRole="button"
              accessibilityLabel="Limpar busca"
              hitSlop={8}
            >
              <Ionicons name="close-circle" size={17} color="#94a3b8" />
            </Pressable>
          )}
        </View>

        {carregando ? (
          <View style={styles.carregandoBox}>
            <ActivityIndicator size="small" color={cores.primaria} />
            <Text style={styles.carregandoTexto}>Carregando produtos...</Text>
          </View>
        ) : (
          <FlatList
            key={`colunas-${colunas}`}
            data={produtosFiltrados}
            numColumns={colunas}
            keyExtractor={(item) => item.id}
            renderItem={renderizarProduto}
            contentContainerStyle={styles.lista}
            columnWrapperStyle={
              colunas > 1 ? { marginHorizontal: -6 } : undefined
            }
            showsVerticalScrollIndicator={false}
            refreshing={carregando}
            onRefresh={carregarProdutos}
            ListEmptyComponent={
              <View style={styles.vazioBox}>
                <Ionicons name="cube-outline" size={24} color="#94a3b8" />
                <Text style={styles.vazio}>Nenhum produto encontrado.</Text>
              </View>
            }
          />
        )}
      </View>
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
    paddingTop: 24,
  },
  cabecalho: {
    gap: 14,
    paddingBottom: 16,
    marginBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  cabecalhoLargo: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  cabecalhoEsquerda: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  botaoVoltar: {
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
    color: "#64748b",
    fontSize: 13,
    marginTop: 2,
  },
  acoes: {
    flexDirection: "row",
    gap: 10,
  },
  acoesLargo: {
    alignSelf: "auto",
  },
  botaoNovo: {
    flex: 1,
    flexDirection: "row",
    backgroundColor: cores.primaria,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  botaoNovoTexto: {
    color: "#ffffff",
    fontWeight: "600",
    fontSize: 14,
  },
  botao: {
    flexDirection: "row",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  botaoTexto: {
    color: "#334155",
    fontWeight: "600",
    fontSize: 14,
  },
  barraBusca: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    paddingHorizontal: 14,
    gap: 10,
    marginBottom: 16,
  },
  campoBusca: {
    flex: 1,
    paddingVertical: 11,
    fontSize: 14.5,
    color: "#0f172a",
  },
  carregandoBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 10,
  },
  carregandoTexto: {
    color: "#64748b",
    fontSize: 14,
  },
  lista: {
    paddingBottom: 32,
  },
  produto: {
    paddingHorizontal: 6,
    marginBottom: 12,
  },
  cardInterno: {
    flex: 1,
    backgroundColor: "#ffffff",
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    justifyContent: "space-between",
  },
  topoCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  tituloGrupo: {
    flex: 1,
  },
  nome: {
    fontSize: 16,
    fontWeight: "700",
    color: "#0f172a",
    letterSpacing: -0.2,
  },
  preco: {
    color: "#0f172a",
    fontSize: 16,
    marginTop: 6,
    fontWeight: "700",
  },
  detalhesEstoque: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  linhaEstoque: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  estoque: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "500",
  },
  status: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusTexto: {
    fontSize: 12,
    fontWeight: "600",
  },
  alertaEstoque: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 999,
  },
  alertaTexto: {
    fontSize: 12,
    fontWeight: "600",
  },
  rodapeCard: {
    marginTop: 14,
  },
  botaoEditar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 10,
    width: "100%",
  },
  botaoEditarTexto: {
    color: "#0f172a",
    fontSize: 13.5,
    fontWeight: "600",
  },
  vazioBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 44,
    gap: 8,
  },
  vazio: {
    textAlign: "center",
    color: "#64748b",
    fontSize: 14,
  },
});