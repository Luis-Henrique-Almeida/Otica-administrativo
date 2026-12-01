import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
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

export default function EditarProduto() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const largo = width >= 900;
  const medio = width >= 600;
  const { id } = useLocalSearchParams<{ id: string }>();

  const [nome, setNome] = useState("");
  const [preco, setPreco] = useState("");
  const [estoque, setEstoque] = useState("");
  const [oticaId, setOticaId] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [ativo, setAtivo] = useState(true);
  const [limiteEstoqueBaixo, setLimiteEstoqueBaixo] = useState("5");

  useEffect(() => {
    carregarProduto();
  }, [id]);

  async function carregarProduto() {
    if (!id || Array.isArray(id)) {
      Alert.alert("Erro", "Produto não identificado.");
      router.back();
      return;
    }

    setCarregando(true);

    try {
      const { data: authData, error: authError } =
        await supabase.auth.getUser();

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
        Alert.alert("Erro", "Não foi possível identificar sua ótica.");
        return;
      }

      const { data, error } = await supabase
        .from("produtos")
        .select("id, nome, preco, estoque, ativo, limite_estoque_baixo")
        .eq("id", id)
        .eq("otica_id", perfil.otica_id)
        .single();

      if (error || !data) {
        Alert.alert("Erro", "Não foi possível carregar esse produto.");
        return;
      }

      const produto = data as Produto;

      setOticaId(perfil.otica_id);
      setNome(produto.nome);
      setPreco(String(produto.preco).replace(".", ","));
      setEstoque(String(produto.estoque));
      setAtivo(produto.ativo);
      setLimiteEstoqueBaixo(String(produto.limite_estoque_baixo ?? 5));
    } catch (erro) {
      Alert.alert("Erro inesperado", String(erro));
    } finally {
      setCarregando(false);
    }
  }

  async function salvarAlteracoes() {
    const nomeLimpo = nome.trim();
    const precoNumerico = Number(preco.trim().replace(",", "."));
    const estoqueNumerico = Number(estoque.trim());

    if (!nomeLimpo || !preco.trim() || !estoque.trim()) {
      Alert.alert("Atenção", "Preencha todos os campos.");
      return;
    }

    if (!Number.isFinite(precoNumerico) || precoNumerico <= 0) {
      Alert.alert("Atenção", "Informe um preço válido.");
      return;
    }

    if (!Number.isInteger(estoqueNumerico) || estoqueNumerico < 0) {
      Alert.alert(
        "Atenção",
        "O estoque deve ser um número inteiro igual ou maior que zero.",
      );
      return;
    }

    if (!id || Array.isArray(id) || !oticaId) {
      Alert.alert("Erro", "Não foi possível identificar o produto.");
      return;
    }

    setSalvando(true);

    try {
      const { data: authData, error: authError } =
        await supabase.auth.getUser();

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

      if (
        perfilError ||
        !perfil ||
        !perfil.ativo ||
        perfil.otica_id !== oticaId
      ) {
        Alert.alert("Erro", "Não foi possível validar o acesso à ótica.");
        return;
      }

      const { data: atualizado, error } = await supabase
        .from("produtos")
        .update({
          nome: nomeLimpo,
          preco: precoNumerico,
          estoque: estoqueNumerico,
          limite_estoque_baixo: Number(limiteEstoqueBaixo),
          ativo: ativo,
        })
        .eq("id", id)
        .eq("otica_id", perfil.otica_id)
        .select("id")
        .maybeSingle();

      if (error) {
        Alert.alert("Erro ao salvar", error.message);
        return;
      }

      if (!atualizado) {
        Alert.alert(
          "Nenhuma alteração salva",
          "O produto não foi encontrado ou você não tem permissão para editá-lo.",
        );
        return;
      }

      console.log("PRODUTO ATUALIZADO COM SUCESSO!");

      setSalvando(false);

      router.replace("/produtos");
    } catch (erro) {
      Alert.alert("Erro inesperado", String(erro));
    } finally {
      setSalvando(false);
    }
  }
  async function excluirProduto() {
    if (!id || Array.isArray(id) || !oticaId) return;

    const executar = async () => {
      setSalvando(true);
      try {
        const { data, error } = await supabase
          .from("produtos")
          .delete()
          .eq("id", id)
          .eq("otica_id", oticaId)
          .select("id"); // sem isso, não dá para saber se apagou

        if (error) {
          if (error.code === "23503") {
            Alert.alert(
              "Não é possível excluir",
              "Este produto já tem vendas registradas. Desative-o em vez de excluir.",
            );
          } else {
            Alert.alert("Erro ao excluir", error.message);
          }
          return;
        }

        if (!data || data.length === 0) {
          Alert.alert(
            "Nada foi excluído",
            "Provavelmente falta uma política de DELETE (RLS) na tabela produtos.",
          );
          return;
        }

        router.back();
      } finally {
        setSalvando(false);
      }
    };

    if (Platform.OS === "web") {
      if (
        window.confirm(`Excluir "${nome}"? Essa ação não pode ser desfeita.`)
      ) {
        await executar();
      }
      return;
    }

    Alert.alert(
      "Excluir produto",
      `Excluir "${nome}"? Essa ação não pode ser desfeita.`,
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Excluir", style: "destructive", onPress: executar },
      ],
    );
  }

  if (carregando) {
    return (
      <View style={styles.carregando}>
        <ActivityIndicator size="small" color={cores.primaria} />
        <Text style={styles.textoCarregando}>Carregando produto...</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollConteudo,
          { paddingHorizontal: largo ? 32 : 18 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.conteudo}>
          <View style={styles.cabecalho}>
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
              <Text style={styles.titulo}>Editar produto</Text>
              <Text style={styles.subtitulo}>
                Atualize as informações do produto.
              </Text>
            </View>
          </View>

          <View style={[styles.formulario, medio && styles.formularioMedio]}>
            <View style={medio ? styles.linhaDupla : undefined}>
              <View style={[styles.campoGrupo, medio && styles.campoMetade]}>
                <Text style={styles.label}>Nome do produto</Text>
                <View style={styles.inputBox}>
                  <Ionicons name="pricetag-outline" size={17} color="#64748b" />
                  <TextInput
                    style={styles.input}
                    value={nome}
                    onChangeText={setNome}
                    placeholder="Nome do produto"
                    placeholderTextColor="#94a3b8"
                    maxLength={120}
                    autoCapitalize="words"
                  />
                </View>
              </View>

              <View style={[styles.campoGrupo, medio && styles.campoMetade]}>
                <Text style={styles.label}>Preço de venda (R$)</Text>
                <View style={styles.inputBox}>
                  <Ionicons name="cash-outline" size={17} color="#64748b" />
                  <TextInput
                    style={styles.input}
                    value={preco}
                    onChangeText={setPreco}
                    placeholder="Ex.: 499,90"
                    placeholderTextColor="#94a3b8"
                    keyboardType="decimal-pad"
                  />
                </View>
              </View>
            </View>

            <View style={medio ? styles.linhaDupla : undefined}>
              <View style={[styles.campoGrupo, medio && styles.campoMetade]}>
                <Text style={styles.label}>Quantidade em estoque</Text>
                <View style={styles.inputBox}>
                  <Ionicons name="cube-outline" size={17} color="#64748b" />
                  <TextInput
                    style={styles.input}
                    value={estoque}
                    onChangeText={setEstoque}
                    placeholder="Ex.: 8"
                    placeholderTextColor="#94a3b8"
                    keyboardType="number-pad"
                  />
                </View>
              </View>

              <View style={[styles.campoGrupo, medio && styles.campoMetade]}>
                <Text style={styles.label}>Limite para estoque baixo</Text>
                <View style={styles.inputBox}>
                  <Ionicons name="warning-outline" size={17} color="#64748b" />
                  <TextInput
                    style={styles.input}
                    value={limiteEstoqueBaixo}
                    onChangeText={setLimiteEstoqueBaixo}
                    placeholder="Ex.: 5"
                    placeholderTextColor="#94a3b8"
                    keyboardType="numeric"
                  />
                </View>
              </View>
            </View>

            <View style={styles.ajudaBox}>
              <Ionicons
                name="information-circle-outline"
                size={15}
                color="#64748b"
              />
              <Text style={styles.ajuda}>
                O alerta aparecerá quando o estoque chegar a essa quantidade ou
                menos.
              </Text>
            </View>

            <View style={styles.statusContainer}>
              <View style={styles.statusInfo}>
                <Text style={styles.labelStatus}>Status do produto</Text>
                <Text style={styles.descricaoStatus}>
                  {ativo
                    ? "O produto está disponível na lista."
                    : "O produto está desativado."}
                </Text>
              </View>

              <TouchableOpacity
                style={[
                  styles.botaoStatus,
                  {
                    backgroundColor: ativo ? "#fef2f2" : "#ecfdf5",
                    borderColor: ativo ? "#fecaca" : "#a7f3d0",
                  },
                ]}
                onPress={() => setAtivo((statusAtual) => !statusAtual)}
                activeOpacity={0.75}
              >
                <Ionicons
                  name={ativo ? "pause-circle-outline" : "play-circle-outline"}
                  size={16}
                  color={ativo ? "#b91c1c" : "#047857"}
                />
                <Text
                  style={[
                    styles.botaoStatusTexto,
                    { color: ativo ? "#b91c1c" : "#047857" },
                  ]}
                >
                  {ativo ? "Desativar" : "Ativar"}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.rodapeAcoes, medio && styles.rodapeAcoesMedio]}>
              <TouchableOpacity
                style={[styles.botao, salvando && styles.botaoDesativado]}
                onPress={salvarAlteracoes}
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
                    <Text style={styles.botaoTexto}>Salvar alterações</Text>
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.botaoExcluir,
                  salvando && styles.botaoDesativado,
                ]}
                onPress={excluirProduto}
                disabled={salvando}
                activeOpacity={0.75}
              >
                <Ionicons name="trash-outline" size={16} color="#b91c1c" />
                <Text style={styles.botaoExcluirTexto}>Excluir produto</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: cores.fundo,
  },
  scrollConteudo: {
    flexGrow: 1,
    alignItems: "center",
    paddingTop: 24,
    paddingBottom: 40,
  },
  conteudo: {
    width: "100%",
    maxWidth: 760,
  },
  carregando: {
    flex: 1,
    backgroundColor: cores.fundo,
    justifyContent: "center",
    alignItems: "center",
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
    paddingBottom: 16,
    marginBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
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
    color: "#0f172a",
    fontSize: 22,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  subtitulo: {
    color: "#64748b",
    fontSize: 13.5,
    marginTop: 2,
  },
  formulario: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 18,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    gap: 14,
  },
  formularioMedio: {
    padding: 24,
  },
  linhaDupla: {
    flexDirection: "row",
    gap: 14,
  },
  campoGrupo: {
    gap: 6,
  },
  campoMetade: {
    flex: 1,
  },
  label: {
    color: "#334155",
    fontSize: 13.5,
    fontWeight: "600",
  },
  inputBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    paddingLeft: 12,
    paddingRight: 10,
    minHeight: 44,
  },
  input: {
    flex: 1,
    paddingVertical: 10,
    paddingLeft: 10,
    paddingRight: 4,
    fontSize: 15,
    color: "#0f172a",
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}),
  },
  ajudaBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 7,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#f1f5f9",
    borderRadius: 10,
    padding: 10,
  },
  ajuda: {
    flex: 1,
    fontSize: 12.5,
    color: "#64748b",
    lineHeight: 17,
  },
  statusContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    padding: 12,
  },
  statusInfo: {
    flex: 1,
  },
  labelStatus: {
    color: "#0f172a",
    fontSize: 13.5,
    fontWeight: "600",
  },
  descricaoStatus: {
    color: "#64748b",
    fontSize: 12.5,
    marginTop: 2,
  },
  botaoStatus: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  botaoStatusTexto: {
    fontSize: 13,
    fontWeight: "600",
  },
  rodapeAcoes: {
    gap: 10,
    marginTop: 6,
  },
  rodapeAcoesMedio: {
    flexDirection: "row-reverse",
    alignItems: "center",
  },
  botao: {
    flexDirection: "row",
    backgroundColor: cores.primaria,
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  botaoDesativado: {
    opacity: 0.6,
  },
  botaoTexto: {
    color: "#ffffff",
    fontSize: 14.5,
    fontWeight: "600",
  },
  botaoExcluir: {
    flexDirection: "row",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#fecaca",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  botaoExcluirTexto: {
    color: "#b91c1c",
    fontSize: 14,
    fontWeight: "600",
  },
});