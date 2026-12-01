import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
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

export default function CadastroProduto() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const largo = width >= 900;
  const medio = width >= 600;

  const [nome, setNome] = useState("");
  const [preco, setPreco] = useState("");
  const [estoque, setEstoque] = useState("");
  const [limiteEstoqueBaixo, setLimiteEstoqueBaixo] = useState("5");
  const [salvando, setSalvando] = useState(false);

  async function cadastrarProduto() {
    const nomeLimpo = nome.trim();
    const precoNumerico = Number(preco.trim().replace(",", "."));
    const estoqueNumerico = Number(estoque);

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

      if (perfilError || !perfil || !perfil.ativo || !perfil.otica_id) {
        Alert.alert("Erro", "Não foi possível identificar sua ótica.");
        return;
      }

      const { error: cadastroError } = await supabase.from("produtos").insert({
        limite_estoque_baixo: Number(limiteEstoqueBaixo),
        otica_id: perfil.otica_id,
        nome: nomeLimpo,
        preco: precoNumerico,
        estoque: estoqueNumerico,
        ativo: true,
      });

      if (cadastroError) {
        Alert.alert("Erro ao cadastrar produto", cadastroError.message);
        return;
      }

      Alert.alert("Sucesso!", "Produto cadastrado com sucesso.");

      setSalvando(false);

      router.replace("/produtos");
    } catch (erro) {
      Alert.alert("Erro inesperado", String(erro));
    } finally {
      setSalvando(false);
    }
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
              <Text style={styles.titulo}>Novo produto</Text>
              <Text style={styles.subtitulo}>
                Cadastre um produto no estoque da sua ótica.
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
                    placeholder="Ex.: Ray-Ban Aviador"
                    placeholderTextColor="#94a3b8"
                    value={nome}
                    onChangeText={setNome}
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
                    placeholder="Ex.: 499,90"
                    placeholderTextColor="#94a3b8"
                    value={preco}
                    onChangeText={setPreco}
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
                    placeholder="Ex.: 8"
                    placeholderTextColor="#94a3b8"
                    value={estoque}
                    onChangeText={setEstoque}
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

            <View style={[styles.rodapeAcoes, medio && styles.rodapeAcoesMedio]}>
              <TouchableOpacity
                style={[styles.botao, salvando && styles.botaoDesativado]}
                onPress={cadastrarProduto}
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
                    <Text style={styles.botaoTexto}>Cadastrar produto</Text>
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.botaoSecundario}
                onPress={() => router.back()}
                disabled={salvando}
                activeOpacity={0.75}
              >
                <Text style={styles.botaoSecundarioTexto}>Cancelar</Text>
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
  botaoSecundario: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  botaoSecundarioTexto: {
    color: "#334155",
    fontSize: 14,
    fontWeight: "600",
  },
});