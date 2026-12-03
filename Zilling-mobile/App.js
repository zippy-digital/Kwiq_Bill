import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AppNavigator from './src/navigation/AppNavigator';
import { AuthProvider } from './src/context/AuthContext';
import { ProductProvider } from './src/context/ProductContext';
import { CustomerProvider } from './src/context/CustomerContext';
import { TransactionProvider } from './src/context/TransactionContext';
import { SettingsProvider } from './src/context/SettingsContext';
// Add 'Platform' here
import { View, Text, StyleSheet, Pressable, Platform } from 'react-native';
import { ExpenseProvider } from './src/context/ExpenseContext'
import { ToastProvider } from './src/context/ToastContext';

// 1. Extract the inner stack that depends on User Data
const AuthenticatedApp = () => {
  const { useAuth } = require('./src/context/AuthContext');
  const { user } = useAuth();

  // Keying by user.id forces a complete unmount/remount of all these providers
  // whenever the user changes (Login/Logout).
  // This ensures no in-memory state (products, customers, etc.) leaks between sessions.
  return (
    <SettingsProvider key={user?.id || 'guest'} user={user}>
      <CustomerProvider>
        <ProductProvider>
          <ExpenseProvider>
            <TransactionProvider>
              <AppNavigator />
            </TransactionProvider>
          </ExpenseProvider>
        </ProductProvider>
      </CustomerProvider>
    </SettingsProvider>
  );
};

export default function App() {
  return (
    <SafeAreaProvider>
      <ToastProvider>
        <AuthProvider>
          <AuthenticatedApp />
        </AuthProvider>
      </ToastProvider>
    </SafeAreaProvider>
  );
}