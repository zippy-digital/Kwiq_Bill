import React, { createContext, useState, useContext, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearDatabase } from '../services/database';
import services from '../services/api';
import { SyncService } from '../services/OneWaySyncService';

const AuthContext = createContext(null);
const AUTH_METHOD_KEY = 'auth_method';
const LOCAL_SYNC_KEYS = [
  'app_settings',
  'last_synced_timestamp',
  'processed_events_ids',
  'pending_upload_queue',
  'settings_dirty',
  'mongo_migration_complete',
  'mongo_migration_in_progress',
  AUTH_METHOD_KEY
];

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const initAuth = async () => {
      try {
        const [savedUser, token, authMethod] = await Promise.all([
          AsyncStorage.getItem('user'),
          AsyncStorage.getItem('token'),
          AsyncStorage.getItem(AUTH_METHOD_KEY)
        ]);

        if (savedUser && token && authMethod === 'password') {
          const profile = await services.auth.getCurrentUser();
          const userData = { ...JSON.parse(savedUser), ...profile };
          await SyncService.initializeForUser();
          await AsyncStorage.setItem('user', JSON.stringify(userData));
          setUser(userData);
        } else {
          if (!(await clearDatabase())) {
            throw new Error('Could not clear previous local account data');
          }
          await AsyncStorage.multiRemove(['user', 'token', ...LOCAL_SYNC_KEYS]);
        }
      } catch (error) {
        console.error('Session restore failed:', error.response?.data?.message || error.message);
        if (error.response?.status === 401) {
          await AsyncStorage.multiRemove(['token', 'user', AUTH_METHOD_KEY]);
        }
      } finally {
        setIsLoading(false);
      }
    };

    initAuth();
  }, []);

  const passwordLogin = async (email, password, onProgress) => {
    let authenticated = false;
    try {
      if (onProgress) onProgress('Checking your account...', 0.1);
      const authResponse = await services.auth.login({ email, password });
      if (!authResponse?.token || !authResponse?.user) {
        throw new Error('The server returned an invalid sign-in response');
      }

      await AsyncStorage.setItem('token', authResponse.token);
      await AsyncStorage.setItem(AUTH_METHOD_KEY, 'password');
      const userData = authResponse.user;
      await AsyncStorage.setItem('user', JSON.stringify(userData));
      authenticated = true;
      await SyncService.initializeForUser((message, progress) => {
        if (onProgress) onProgress(message, progress || 0.5);
      });

      if (onProgress) onProgress('Finishing up...', 1);
      await AsyncStorage.setItem('user', JSON.stringify(userData));
      setUser(userData);
      return userData;
    } catch (error) {
      if (!authenticated && error.response?.status === 401) {
        await AsyncStorage.multiRemove(['token', 'user', AUTH_METHOD_KEY]);
      }
      console.error('Sign-in failed:', error.response?.data?.message || error.message);
      throw new Error(error.response?.data?.message || error.message || 'Sign-in failed');
    }
  };

  const logout = async () => {
    const pendingSync = await SyncService.getPendingQueueLength();
    if (pendingSync > 0) {
      await SyncService.retryQueue();
      const remainingSync = await SyncService.getPendingQueueLength();
      if (remainingSync > 0) {
        throw new Error(`${remainingSync} changes are still waiting to sync`);
      }
    }

    setUser(null);
    await clearDatabase();
    await AsyncStorage.multiRemove(['user', 'token', ...LOCAL_SYNC_KEYS]);
  };

  return (
    <AuthContext.Provider value={{ user, passwordLogin, logout, isLoading }}>
      {children}
    </AuthContext.Provider>
  );
};
