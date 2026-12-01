import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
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
import { supabase } from "../supabase";
import { cores, NOME_APP } from "../tema";

const USAR_DRIVER_NATIVO = Platform.OS !== "web";

type Campo = "nome" | "email" | "senha" | "confirmarSenha" | null;
type ModoTela = "login" | "cadastro";
type TipoAlerta = "sucesso" | "erro" | "aviso";

type EstadoAlerta = {
  visivel: boolean;
  tipo: TipoAlerta;
  titulo: string;
  mensagem: string;
  aoFechar?: () => void;
};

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

export default function Login() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const telaLarga = width >= 900;

  const [modo, setModo] = useState<ModoTela>("login");
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [confirmarSenha, setConfirmarSenha] = useState("");
  const [carregando, setCarregando] = useState(false);

  // ---- estados apenas visuais ----
  const [focado, setFocado] = useState<Campo>(null);
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [alerta, setAlerta] = useState<EstadoAlerta>({
    visivel: false,
    tipo: "aviso",
    titulo: "",
    mensagem: "",
  });

  const emailRef = useRef<TextInput>(null);
  const senhaRef = useRef<TextInput>(null);
  const confirmarSenhaRef = useRef<TextInput>(null);

  // ---- animações ----
  const entrada = useRef(new Animated.Value(0)).current;
  const tremer = useRef(new Animated.Value(0)).current;
  const escalaBotao = useRef(new Animated.Value(1)).current;

  function mostrarAlerta(
    tipo: TipoAlerta,
    titulo: string,
    mensagem = "",
    aoFechar?: () => void,
  ) {
    setAlerta({
      visivel: true,
      tipo,
      titulo,
      mensagem,
      aoFechar,
    });
  }

  function fecharAlerta() {
    const callback = alerta.aoFechar;
    setAlerta((anterior) => ({
      ...anterior,
      visivel: false,
      aoFechar: undefined,
    }));
    if (callback) callback();
  }

  useEffect(() => {
    Animated.timing(entrada, {
      toValue: 1,
      duration: 600,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USAR_DRIVER_NATIVO,
    }).start();
  }, [entrada]);

  function tremerCard() {
    tremer.setValue(0);
    Animated.sequence([
      Animated.timing(tremer, {
        toValue: 1,
        duration: 60,
        useNativeDriver: USAR_DRIVER_NATIVO,
      }),
      Animated.timing(tremer, {
        toValue: -1,
        duration: 100,
        useNativeDriver: USAR_DRIVER_NATIVO,
      }),
      Animated.timing(tremer, {
        toValue: 1,
        duration: 100,
        useNativeDriver: USAR_DRIVER_NATIVO,
      }),
      Animated.timing(tremer, {
        toValue: 0,
        duration: 60,
        useNativeDriver: USAR_DRIVER_NATIVO,
      }),
    ]).start();
  }

  function pressionarBotao(dentro: boolean) {
    Animated.spring(escalaBotao, {
      toValue: dentro ? 0.98 : 1,
      useNativeDriver: USAR_DRIVER_NATIVO,
      speed: 40,
      bounciness: 5,
    }).start();
  }

  function alternarModo(novoModo: ModoTela) {
    setModo(novoModo);
    setSenha("");
    setConfirmarSenha("");
    setFocado(null);
  }

  // ---- lógica de login (inalterada) ----
  async function fazerLogin() {
    if (!email.trim() || !senha) {
      tremerCard();
      mostrarAlerta("aviso", "Atenção", "Preencha o e-mail e a senha.");
      return;
    }

    try {
      setCarregando(true);

      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password: senha,
      });

      if (error) {
        tremerCard();
        mostrarAlerta("erro", "Erro ao entrar", error.message);
        return;
      }

      const { data: perfil, error: erroPerfil } = await supabase
        .from("usuarios")
        .select("id, nome, role, otica_id, ativo")
        .eq("id", data.user.id)
        .single();

      if (erroPerfil || !perfil) {
        mostrarAlerta(
          "erro",
          "Erro no perfil",
          "Login realizado, mas não foi possível encontrar seu perfil na tabela usuarios.",
        );
        return;
      }

      if (!perfil.ativo) {
        await supabase.auth.signOut();
        mostrarAlerta("aviso", "Acesso bloqueado", "Este usuário está inativo.");
        return;
      }

      router.replace("/dashboard");
    } catch (erro) {
      mostrarAlerta("erro", "Erro", String(erro));
    } finally {
      setCarregando(false);
    }
  }

  // ---- lógica de cadastro sincronizada via trigger do Supabase ----
  async function fazerCadastro() {
    if (!nome.trim() || !email.trim() || !senha || !confirmarSenha) {
      tremerCard();
      mostrarAlerta(
        "aviso",
        "Atenção",
        "Preencha nome, e-mail, senha e confirmação de senha.",
      );
      return;
    }

    if (senha.length < 6) {
      tremerCard();
      mostrarAlerta("aviso", "Atenção", "A senha deve ter pelo menos 6 caracteres.");
      return;
    }

    if (senha !== confirmarSenha) {
      tremerCard();
      mostrarAlerta(
        "aviso",
        "Atenção",
        "A senha e a confirmação de senha não conferem.",
      );
      return;
    }

    try {
      setCarregando(true);

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password: senha,
        options: {
          data: {
            nome: nome.trim(),
          },
        },
      });

      if (error) {
        tremerCard();
        mostrarAlerta("erro", "Erro ao cadastrar", error.message);
        return;
      }

      if (data.session) {
        router.replace("/dashboard");
        return;
      }

      mostrarAlerta(
        "sucesso",
        "Cadastro realizado",
        "Conta criada com sucesso! Verifique seu e-mail para confirmar o cadastro antes de fazer login.",
        () => alternarModo("login"),
      );
    } catch (erro) {
      mostrarAlerta("erro", "Erro", String(erro));
    } finally {
      setCarregando(false);
    }
  }

  const translateEntrada = entrada.interpolate({
    inputRange: [0, 1],
    outputRange: [20, 0],
  });
  const translateTremer = tremer.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: [-10, 0, 10],
  });

  const ehCadastro = modo === "cadastro";
  const visualAlerta = ESTILO_ALERTA[alerta.tipo];

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { padding: telaLarga ? 32 : 20 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          style={[
            styles.shell,
            telaLarga ? styles.shellLarga : styles.shellEstreita,
            telaLarga && { width: Math.min(width - 64, 1020) },
            {
              opacity: entrada,
              transform: [
                { translateY: translateEntrada },
                { translateX: translateTremer },
              ],
            },
          ]}
        >
          {/* ---------- Painel da marca (só em telas largas) ---------- */}
          {telaLarga && (
            <View style={styles.marca}>
              <Image
                source={require("../../assets/expo.icon/Assets/homem.png")}
                style={styles.foto}
                resizeMode="cover"
              />
              <View pointerEvents="none" style={styles.veu} />

              <View>
                <View style={styles.marcaSelo}>
                  <Ionicons name="glasses-outline" size={16} color="#e2e8f0" />
                  <Text style={styles.marcaSeloTexto}>{NOME_APP}</Text>
                </View>

                <Text style={styles.marcaTitulo}>
                  Sua ótica sempre em foco.
                </Text>
                <Text style={styles.marcaTexto}>
                  Clientes, vendas e estoque reunidos em um só lugar, com a
                  clareza que o seu dia a dia pede.
                </Text>

                <View style={styles.beneficios}>
                  <Beneficio icone="people-outline" texto="Clientes e receitas" />
                  <Beneficio icone="cube-outline" texto="Controle de estoque" />
                  <Beneficio
                    icone="stats-chart-outline"
                    texto="Vendas e relatórios"
                  />
                </View>
              </View>
            </View>
          )}

          {/* ---------- Formulário ---------- */}
          <View style={[styles.form, telaLarga && styles.formLarga]}>
            <Text style={[styles.title, !telaLarga && styles.titleCentro]}>
              {ehCadastro
                ? "Criar conta"
                : telaLarga
                  ? "Bem-vindo de volta"
                  : NOME_APP}
            </Text>
            <Text style={[styles.subtitle, !telaLarga && styles.titleCentro]}>
              {ehCadastro
                ? `Cadastre-se no ${NOME_APP} para acessar o sistema.`
                : telaLarga
                  ? `Entre no ${NOME_APP} para acessar o painel administrativo.`
                  : "Painel Administrativo"}
            </Text>

            {/* Nome (apenas no cadastro) */}
            {ehCadastro && (
              <>
                <Text style={styles.label}>Nome completo</Text>
                <View
                  style={[
                    styles.inputBox,
                    focado === "nome" && styles.inputBoxFocado,
                  ]}
                >
                  <Ionicons
                    name="person-outline"
                    size={19}
                    color={focado === "nome" ? cores.primaria : "#94a3b8"}
                  />
                  <TextInput
                    style={styles.input}
                    placeholder="Digite seu nome completo"
                    placeholderTextColor="#94a3b8"
                    autoCapitalize="words"
                    autoCorrect={false}
                    autoComplete="name"
                    textContentType="name"
                    returnKeyType="next"
                    value={nome}
                    onChangeText={setNome}
                    onFocus={() => setFocado("nome")}
                    onBlur={() => setFocado(null)}
                    onSubmitEditing={() => emailRef.current?.focus()}
                    blurOnSubmit={false}
                  />
                </View>
              </>
            )}

            {/* E-mail */}
            <Text style={styles.label}>E-mail</Text>
            <View
              style={[
                styles.inputBox,
                focado === "email" && styles.inputBoxFocado,
              ]}
            >
              <Ionicons
                name="mail-outline"
                size={19}
                color={focado === "email" ? cores.primaria : "#94a3b8"}
              />
              <TextInput
                ref={emailRef}
                style={styles.input}
                placeholder="Digite seu e-mail"
                placeholderTextColor="#94a3b8"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="next"
                value={email}
                onChangeText={setEmail}
                onFocus={() => setFocado("email")}
                onBlur={() => setFocado(null)}
                onSubmitEditing={() => senhaRef.current?.focus()}
                blurOnSubmit={false}
              />
            </View>

            {/* Senha */}
            <Text style={styles.label}>Senha</Text>
            <View
              style={[
                styles.inputBox,
                focado === "senha" && styles.inputBoxFocado,
              ]}
            >
              <Ionicons
                name="lock-closed-outline"
                size={19}
                color={focado === "senha" ? cores.primaria : "#94a3b8"}
              />
              <TextInput
                ref={senhaRef}
                style={styles.input}
                placeholder="Digite sua senha"
                placeholderTextColor="#94a3b8"
                secureTextEntry={!mostrarSenha}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete={ehCadastro ? "new-password" : "password"}
                textContentType={ehCadastro ? "newPassword" : "password"}
                returnKeyType={ehCadastro ? "next" : "go"}
                value={senha}
                onChangeText={setSenha}
                onFocus={() => setFocado("senha")}
                onBlur={() => setFocado(null)}
                onSubmitEditing={() => {
                  if (ehCadastro) {
                    confirmarSenhaRef.current?.focus();
                  } else {
                    fazerLogin();
                  }
                }}
                blurOnSubmit={!ehCadastro}
              />
              <Pressable
                onPress={() => setMostrarSenha((v) => !v)}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={
                  mostrarSenha ? "Ocultar senha" : "Mostrar senha"
                }
                style={({ pressed }) => [
                  styles.olho,
                  pressed && { opacity: 0.5 },
                ]}
              >
                <Ionicons
                  name={mostrarSenha ? "eye-off-outline" : "eye-outline"}
                  size={20}
                  color={mostrarSenha ? cores.primaria : "#94a3b8"}
                />
              </Pressable>
            </View>

            {/* Confirmar senha (apenas no cadastro) */}
            {ehCadastro && (
              <>
                <Text style={styles.label}>Confirmar senha</Text>
                <View
                  style={[
                    styles.inputBox,
                    focado === "confirmarSenha" && styles.inputBoxFocado,
                  ]}
                >
                  <Ionicons
                    name="lock-closed-outline"
                    size={19}
                    color={
                      focado === "confirmarSenha" ? cores.primaria : "#94a3b8"
                    }
                  />
                  <TextInput
                    ref={confirmarSenhaRef}
                    style={styles.input}
                    placeholder="Repita sua senha"
                    placeholderTextColor="#94a3b8"
                    secureTextEntry={!mostrarSenha}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="new-password"
                    textContentType="newPassword"
                    returnKeyType="go"
                    value={confirmarSenha}
                    onChangeText={setConfirmarSenha}
                    onFocus={() => setFocado("confirmarSenha")}
                    onBlur={() => setFocado(null)}
                    onSubmitEditing={fazerCadastro}
                  />
                </View>
              </>
            )}

            {/* Botão principal */}
            <Animated.View style={{ transform: [{ scale: escalaBotao }] }}>
              <Pressable
                style={[styles.button, carregando && styles.buttonCarregando]}
                onPress={ehCadastro ? fazerCadastro : fazerLogin}
                onPressIn={() => pressionarBotao(true)}
                onPressOut={() => pressionarBotao(false)}
                disabled={carregando}
                accessibilityRole="button"
              >
                {carregando ? (
                  <>
                    <ActivityIndicator color="#ffffff" size="small" />
                    <Text style={styles.buttonText}>
                      {ehCadastro ? "Cadastrando..." : "Entrando..."}
                    </Text>
                  </>
                ) : (
                  <>
                    <Text style={styles.buttonText}>
                      {ehCadastro ? "Criar conta" : "Entrar"}
                    </Text>
                    <Ionicons
                      name={ehCadastro ? "person-add-outline" : "arrow-forward"}
                      size={18}
                      color="#ffffff"
                    />
                  </>
                )}
              </Pressable>
            </Animated.View>

            {/* Alternar entre login e cadastro */}
            <Pressable
              style={styles.alternarBotao}
              onPress={() => alternarModo(ehCadastro ? "login" : "cadastro")}
              disabled={carregando}
            >
              <Text style={styles.alternarTexto}>
                {ehCadastro
                  ? "Já tem uma conta? Entrar"
                  : "Não tem conta? Criar conta"}
              </Text>
            </Pressable>
          </View>
        </Animated.View>
      </ScrollView>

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
    </KeyboardAvoidingView>
  );
}

function Beneficio({
  icone,
  texto,
}: {
  icone: keyof typeof Ionicons.glyphMap;
  texto: string;
}) {
  return (
    <View style={styles.beneficioItem}>
      <View style={styles.beneficioIconeBox}>
        <Ionicons name={icone} size={16} color="#ffffff" />
      </View>
      <Text style={styles.beneficioTexto}>{texto}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: cores.fundo,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  shell: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    overflow: "hidden",
  },
  shellLarga: {
    flexDirection: "row",
  },
  shellEstreita: {
    width: "100%",
    maxWidth: 420,
    padding: 24,
  },
  marca: {
    flex: 1,
    padding: 36,
    justifyContent: "flex-end",
    position: "relative",
    backgroundColor: cores.primaria,
  },
  foto: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: "100%",
    height: "100%",
  },
  veu: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(15, 23, 42, 0.62)",
  },
  marcaSelo: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.14)",
    marginBottom: 14,
  },
  marcaSeloTexto: {
    color: "#ffffff",
    fontSize: 12.5,
    fontWeight: "600",
    letterSpacing: 0.2,
  },
  marcaTitulo: {
    fontSize: 28,
    fontWeight: "700",
    color: "#ffffff",
    letterSpacing: -0.4,
    marginBottom: 10,
  },
  marcaTexto: {
    fontSize: 14.5,
    color: "#e2e8f0",
    lineHeight: 22,
    marginBottom: 22,
  },
  beneficios: {
    gap: 12,
  },
  beneficioItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  beneficioIconeBox: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: "rgba(255, 255, 255, 0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  beneficioTexto: {
    color: "#ffffff",
    fontSize: 13.5,
    fontWeight: "500",
  },
  form: {
    flex: 1,
  },
  formLarga: {
    padding: 40,
    justifyContent: "center",
  },
  title: {
    fontSize: 24,
    fontWeight: "700",
    color: "#0f172a",
    letterSpacing: -0.3,
    marginBottom: 6,
  },
  titleCentro: {
    textAlign: "center",
  },
  subtitle: {
    fontSize: 14,
    color: "#64748b",
    lineHeight: 20,
    marginBottom: 20,
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: "#334155",
    marginBottom: 6,
    marginTop: 12,
  },
  inputBox: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 48,
    backgroundColor: "#ffffff",
    gap: 10,
  },
  inputBoxFocado: {
    borderColor: cores.primaria,
    backgroundColor: "#fafcff",
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: "#0f172a",
    height: "100%",
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}),
  },
  olho: {
    padding: 4,
  },
  button: {
    marginTop: 22,
    backgroundColor: cores.primaria,
    height: 48,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  buttonCarregando: {
    opacity: 0.75,
  },
  buttonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "600",
  },
  alternarBotao: {
    marginTop: 16,
    alignItems: "center",
    paddingVertical: 6,
  },
  alternarTexto: {
    fontSize: 13.5,
    fontWeight: "600",
    color: cores.primaria,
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