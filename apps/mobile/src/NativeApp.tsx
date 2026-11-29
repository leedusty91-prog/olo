import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { Settings, authHeaders, connectSettings, fetchPersona } from "./api";
import { HomeScreen } from "./HomeScreen";
import { InsightsScreen } from "./InsightsScreen";
import { NotebookScreen } from "./NotebookScreen";
import { OnboardingScreen } from "./OnboardingScreen";
import { GardenScreen } from "./GardenScreen";
import { ProfileScreen } from "./ProfileScreen";
import { SettingsScreen, loadSettings, saveSettings } from "./SettingsScreen";
import { loadOnboarded, saveOnboarded } from "./onboarding";
import { getItem, setItem } from "./storage";
import { applyPixelFont } from "./pixelFont";
import { tap } from "./haptics";
import { FONT, TOUCH, colors, pixelBox, spacing, type } from "./theme";

// 纯聊天布局：主界面只有聊天（+ 右上 ☰ 菜单），其它页从菜单打开，盖在聊天上，左上「‹ 返回」。
export type PageKey = "notebook" | "insights" | "garden" | "profile";
const TITLES: Record<PageKey, string> = { notebook: "日记", insights: "洞察", garden: "花园", profile: "我的 · 商店" };

const SESSION_KEY = "olo.session";

function Loading({ label }: { label: string }) {
  return (
    <SafeAreaView style={styles.center}>
      <View style={[styles.loadCard, pixelBox]}>
        <ActivityIndicator color={colors.accent} />
        <Text style={styles.loadText}>{label}</Text>
      </View>
    </SafeAreaView>
  );
}

function PageShell({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  const [fade] = useState(() => new Animated.Value(0));
  useEffect(() => { Animated.timing(fade, { toValue: 1, duration: 180, useNativeDriver: true }).start(); }, []);
  return (
    <Animated.View style={[styles.pageOver, { opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }]}>
      <SafeAreaView style={styles.app} edges={["top", "left", "right"]}>
        <View style={styles.pageBar}>
          <Pressable testID="back" accessibilityRole="button" accessibilityLabel="返回聊天" onPress={() => { tap("select"); onBack(); }} style={({ pressed }) => [styles.backBtn, pixelBox, pressed && styles.pressed]}>
            <Text style={styles.backText}>‹ 返回</Text>
          </Pressable>
          <Text style={styles.pageTitle} accessibilityRole="header" accessibilityLabel={title} />
          <View style={{ width: 76 }} />
        </View>
        <View style={styles.pageBody}>{children}</View>
      </SafeAreaView>
    </Animated.View>
  );
}

export default function NativeApp() {
  return (
    <SafeAreaProvider>
      <Root />
    </SafeAreaProvider>
  );
}

function Root() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [editing, setEditing] = useState(false);
  const [settingsError, setSettingsError] = useState<string>();
  const [connecting, setConnecting] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [page, setPage] = useState<PageKey | null>(null);
  const [fontsLoaded, fontError] = useFonts({ [FONT]: require("../assets/fonts/FusionPixel.ttf") });
  if (fontsLoaded) applyPixelFont();
  const [onboarded, setOnboarded] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const loaded = await loadSettings();
      let next = loaded;
      if (loaded.baseUrl) {
        try {
          next = await connectSettings(loaded);
          if (Boolean(next.guest) !== Boolean(loaded.guest)) await setItem(SESSION_KEY, "");
          await saveSettings(next);
        } catch { /* 离线：用上次记下的 */ }
      }
      if (!alive) return;
      setSettings(next);
      setEditing(!next.baseUrl || (!next.token && !next.guest));
      let done = await loadOnboarded();
      // 相遇记在账号上：这台设备没记过，就问一下服务器（访客用 X-Olo-Guest）
      if (!done && next.baseUrl && (next.token || next.guest)) {
        try {
          done = Boolean((await fetchPersona(next)).onboarded);
          if (done) await saveOnboarded();
        } catch { /* 离线：照常走相遇 */ }
      }
      if (alive) setOnboarded(done);
    })();
    return () => { alive = false; };
  }, []);

  async function openSession(next: Settings): Promise<void> {
    const response = await fetch(`${next.baseUrl.replace(/\/$/, "")}/v1/sessions`, {
      method: "POST",
      headers: authHeaders(next),
    });
    if (!response.ok) {
      throw new Error("打不开会话");
    }
    const body = (await response.json()) as { id: string };
    setSessionId(body.id);
    await setItem(SESSION_KEY, body.id);
  }

  // 有设置就直接恢复/创建会话，不用每次重新点保存。
  useEffect(() => {
    if (!settings || editing || sessionId) return;
    let alive = true;
    (async () => {
      const saved = await getItem(SESSION_KEY);
      if (saved) {
        if (alive) setSessionId(saved);
        return;
      }
      try {
        await openSession(settings);
      } catch {
        if (alive) setEditing(true);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, editing, sessionId]);

  if (!fontsLoaded && !fontError) return <Loading label="olo 在找字…" />;
  if (!settings || onboarded === null) return <Loading label="olo 醒过来了…" />;

  if (editing) {
    const canBack = Boolean(settings.baseUrl && (settings.token || settings.guest) && sessionId);
    return (
      <SafeAreaView style={styles.app}>
        <StatusBar style="dark" />
        {canBack ? (
          <View style={styles.pageBar}>
            <Pressable testID="back" accessibilityRole="button" onPress={() => setEditing(false)} style={({ pressed }) => [styles.backBtn, pixelBox, pressed && styles.pressed]}>
              <Text style={styles.backText}>‹ 返回</Text>
            </Pressable>
            <Text style={styles.pageTitle}>设置</Text>
            <View style={{ width: 76 }} />
          </View>
        ) : null}
        <SettingsScreen
          initial={settings}
          error={settingsError}
          busy={connecting}
          onDone={async (draft) => {
            setConnecting(true);
            setSettingsError(undefined);
            try {
              const next = await connectSettings(draft);
              await saveSettings(next);
              setSettings(next);
              await openSession(next);
              setEditing(false);
            } catch (err) {
              setSettingsError(err instanceof Error ? err.message : "连不上");
            } finally {
              setConnecting(false);
            }
          }}
        />
      </SafeAreaView>
    );
  }

  if (!sessionId) return <Loading label="正在接通 olo…" />;

  if (!onboarded) {
    return (
      <SafeAreaView style={styles.app}>
        <StatusBar style="dark" />
        <OnboardingScreen settings={settings} onDone={() => setOnboarded(true)} />
      </SafeAreaView>
    );
  }

  const openSettings = () => { setPage(null); setEditing(true); };
  return (
    <View style={styles.app}>
      <StatusBar style="dark" />
      <HomeScreen settings={settings} sessionId={sessionId} onOpenSettings={openSettings} onNavigate={(k) => setPage(k)} active={page === null} />
      {page ? (
        <PageShell title={TITLES[page]} onBack={() => setPage(null)}>
          {page === "notebook" ? <NotebookScreen settings={settings} sessionId={sessionId} onOpenSettings={openSettings} active /> : null}
          {page === "insights" ? <InsightsScreen settings={settings} sessionId={sessionId} onOpenSettings={openSettings} active /> : null}
          {page === "garden" ? <GardenScreen settings={settings} onOpenSettings={openSettings} active /> : null}
          {page === "profile" ? <ProfileScreen settings={settings} onOpenSettings={openSettings} active /> : null}
        </PageShell>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg },
  loadCard: { backgroundColor: colors.card, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, alignItems: "center", gap: spacing.sm },
  loadText: { color: colors.muted, fontSize: type.sm },
  pageOver: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.bg, zIndex: 30 },
  pageBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.xs },
  backBtn: { minHeight: TOUCH, minWidth: 76, paddingHorizontal: spacing.sm, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
  backText: { color: colors.ink, fontSize: type.md },
  pageTitle: { color: colors.ink, fontSize: type.lg },
  pageBody: { flex: 1 },
  pressed: { transform: [{ translateX: 2 }, { translateY: 2 }], shadowOffset: { width: 2, height: 2 } },
});
