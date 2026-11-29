import React, { useRef, useState } from 'react';
import {
  View, Text, StyleSheet, ActivityIndicator, Pressable, TextInput,
  KeyboardAvoidingView, ScrollView, Platform
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Eye, EyeOff, LockKeyhole, Mail, Zap } from 'lucide-react-native';
import { useAuth } from '../../context/AuthContext';
import DataSyncPage from './DataSyncPage';

export default function LoginPage() {
  const { passwordLogin } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [syncProgress, setSyncProgress] = useState(0);
  const [syncMessage, setSyncMessage] = useState('Checking your account...');
  const [error, setError] = useState(null);
  const scrollViewRef = useRef(null);
  const passwordInputRef = useRef(null);

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      setError('Enter your email address and password.');
      return;
    }

    try {
      setIsAuthenticating(true);
      setError(null);
      setSyncProgress(0.1);
      setIsSyncing(true);

      await passwordLogin(email.trim(), password, (message, progress) => {
        setSyncMessage(message);
        if (progress !== undefined) setSyncProgress(progress);
      });
    } catch (loginError) {
      setIsSyncing(false);
      setError(loginError.message || 'Sign-in failed.');
    } finally {
      setIsAuthenticating(false);
    }
  };

  if (isSyncing) {
    return <DataSyncPage progressMessage={syncMessage} progressValue={syncProgress} />;
  }

  return (
    <View style={styles.container}>
      <LinearGradient colors={['#0f172a', '#1e293b', '#334155']} style={styles.background} />
      <KeyboardAvoidingView
        style={styles.keyboardAvoiding}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
        <View style={styles.header}>
          <View style={styles.logoContainer}>
            <LinearGradient colors={['#2563eb', '#3b82f6']} style={styles.logoGradient}>
              <Zap size={40} color="white" />
            </LinearGradient>
          </View>
          <Text style={styles.brandName}>Kwiq Billing</Text>
          <Text style={styles.tagline}>Smart Billing for Modern Business</Text>
        </View>

        <View style={styles.authCard}>
          <Text style={styles.welcomeText}>Welcome Back</Text>
          <Text style={styles.instructionText}>Sign in with the account provided by your administrator.</Text>

          <Text style={styles.fieldLabel}>Email address</Text>
          <View style={styles.inputContainer}>
            <Mail size={18} color="#64748b" />
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              placeholder="name@example.com"
              placeholderTextColor="#94a3b8"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              editable={!isAuthenticating}
              returnKeyType="next"
              blurOnSubmit={false}
              onSubmitEditing={() => passwordInputRef.current?.focus()}
            />
          </View>

          <Text style={styles.fieldLabel}>Password</Text>
          <View style={styles.inputContainer}>
            <LockKeyhole size={18} color="#64748b" />
            <TextInput
              ref={passwordInputRef}
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              placeholder="Enter your password"
              placeholderTextColor="#94a3b8"
              secureTextEntry={!showPassword}
              autoComplete="password"
              textContentType="password"
              editable={!isAuthenticating}
              returnKeyType="go"
              onFocus={() => {
                setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 120);
              }}
              onSubmitEditing={handleLogin}
            />
            <Pressable
              onPress={() => setShowPassword(value => !value)}
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              hitSlop={10}
            >
              {showPassword ? <EyeOff size={18} color="#64748b" /> : <Eye size={18} color="#64748b" />}
            </Pressable>
          </View>

          {error && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <Pressable
            style={({ pressed }) => [
              styles.loginButton,
              pressed && styles.loginButtonPressed,
              isAuthenticating && styles.loginButtonDisabled
            ]}
            onPress={handleLogin}
            disabled={isAuthenticating}
          >
            {isAuthenticating ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.loginButtonText}>Sign in</Text>
            )}
          </Pressable>

          <Text style={styles.adminNote}>Need an account or password reset? Contact your administrator.</Text>
        </View>
        <Text style={styles.copyright}>© 2026 Kwiq Billing Inc.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a' },
  keyboardAvoiding: { flex: 1 },
  background: { ...StyleSheet.absoluteFillObject },
  content: { flexGrow: 1, padding: 24, paddingBottom: 40, justifyContent: 'center', alignItems: 'center' },
  header: { alignItems: 'center', marginBottom: 36 },
  logoContainer: { width: 72, height: 72, borderRadius: 22, overflow: 'hidden', marginBottom: 14 },
  logoGradient: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  brandName: { fontSize: 32, fontWeight: '900', color: '#fff' },
  tagline: { fontSize: 14, color: '#94a3b8', marginTop: 8 },
  authCard: { width: '100%', maxWidth: 440, backgroundColor: '#fff', borderRadius: 28, padding: 26 },
  welcomeText: { fontSize: 24, fontWeight: '800', color: '#0f172a', textAlign: 'center' },
  instructionText: { fontSize: 14, color: '#64748b', textAlign: 'center', marginTop: 8, marginBottom: 24 },
  fieldLabel: { fontSize: 13, fontWeight: '700', color: '#334155', marginBottom: 8, marginTop: 14 },
  inputContainer: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#fff'
  },
  input: { flex: 1, minWidth: 0, color: '#0f172a', fontSize: 15, paddingVertical: 12 },
  loginButton: {
    width: '100%',
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563eb',
    borderRadius: 14,
    marginTop: 24
  },
  loginButtonPressed: { opacity: 0.8 },
  loginButtonDisabled: { opacity: 0.6 },
  loginButtonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  errorBox: { backgroundColor: '#fee2e2', padding: 12, borderRadius: 12, width: '100%', marginTop: 18 },
  errorText: { color: '#dc2626', textAlign: 'center' },
  adminNote: { color: '#64748b', fontSize: 12, textAlign: 'center', marginTop: 18, lineHeight: 18 },
  copyright: { color: '#64748b', textAlign: 'center', marginTop: 24 }
});
