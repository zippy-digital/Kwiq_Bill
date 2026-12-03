import React, { createContext, useContext, useState, useEffect } from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';

import { triggerAutoSave } from '../services/autosaveService';

const SettingsContext = createContext();

export const useSettings = () => useContext(SettingsContext);

export const SettingsProvider = ({ children, user }) => {
    const [settings, setSettings] = useState({
        store: {
            name: '',
            legalName: '',
            businessType: 'Proprietorship',
            contact: '',
            email: '',
            website: '',
            whatsapp: '',
            address: {
                street: '',
                area: '',
                city: '',
                state: '',
                pincode: ''
            },
            gstin: '',
            fssai: '',
            logo: null
        },
        bankDetails: {
            accountName: '',
            accountNumber: '',
            ifsc: '',
            bankName: '',
            branch: ''
        },
        tax: {
            gstEnabled: true,
            defaultType: 'Exclusive',
            taxGroups: [
                { id: '1', name: 'GST 18%', rate: 18, cgst: 9, sgst: 9, igst: 18, active: true },
                { id: '2', name: 'GST 5%', rate: 5, cgst: 2.5, sgst: 2.5, igst: 5, active: true }
            ]
        },
        invoice: {
            template: 'Classic',
            billTemplate: 'Classic',
            headerTitle: 'Tax Invoice',
            footerNote: 'Thank you for shopping!',
            termsAndConditions: '1. Goods once sold will not be taken back.',
            invoicePaperSize: 'A4',
            billPaperSize: '80mm',
            showLogo: true,
            showWatermark: false,
            showStoreAddress: true,
            showTaxBreakup: true,
            showHsn: true,
            showMrp: true,
            showSavings: true,
            showCustomerGstin: true,
            showQrcode: true,
            showTerms: true,
            showLoyaltyPoints: false,
            showSignature: true,
            selectedPrinter: null
        },
        defaults: {
            language: 'en',
            currency: 'INR',
            autoSave: false
        },
        user: {
            fullName: '',
            mobile: '',
            email: '',
            role: 'Owner',
            consent: {
                analytics: true,
                contact: true
            }
        },
        onboardingCompletedAt: null,
        lastUpdatedAt: null
    });

    const [loading, setLoading] = useState(true);
    const [syncStatus, setSyncStatus] = useState('');
    const [lastEventSyncTime, setLastEventSyncTime] = useState(null);
    const [isSettingsDirty, setIsSettingsDirty] = useState(false);
    const [queueLength, setQueueLength] = useState(0);
    const [isUploading, setIsUploading] = useState(false);

    const checkQueueStatus = async () => {
        try {
            const { SyncService } = require('../services/OneWaySyncService');
            const len = await SyncService.getPendingQueueLength();
            setQueueLength(len);
            return len;
        } catch (e) {
            console.log("Queue Check Error:", e);
            setSyncStatus('Unable to check pending uploads');
            throw e;
        }
    };

    const loadSettings = async () => {
        try {
            const saved = await AsyncStorage.getItem('app_settings');
            if (saved) {
                setSettings(JSON.parse(saved));
            }

            const dirty = await AsyncStorage.getItem('settings_dirty');
            if (dirty === 'true') setIsSettingsDirty(true);
        } catch (error) {
            console.error('Failed to load settings', error);
        }
    };

    const loadSyncTime = async () => {
        const time = await AsyncStorage.getItem('last_synced_timestamp');
        if (time) setLastEventSyncTime(time);
    };

    const syncAllData = async (isManual = true) => {
        if (!user || !user.id) return false;
        if (isManual) setLoading(true);
        setSyncStatus('Starting sync...');
        setIsUploading(true);

        try {
            const { SyncService } = require('../services/OneWaySyncService');

            // 0. Update Queue Count
            setSyncStatus('Checking pending uploads...');
            let qLen = await checkQueueStatus();

            // 1. Retry pending uploads
            if (qLen > 0) {
                setSyncStatus(`Pushing ${qLen} pending changes...`);
                await SyncService.retryQueue();
                qLen = await checkQueueStatus(); // Re-check after retry
            }

            if (qLen > 0) {
                setSyncStatus('Waiting for pending uploads...');
                return false;
            }

            // 2. Fetch and apply new cloud events
            setSyncStatus('Checking for cloud updates...');
            const syncResult = await SyncService.syncDown((msg) => setSyncStatus(msg));
            if (!syncResult.success) {
                throw new Error(syncResult.error || 'Cloud sync failed');
            }
            await loadSettings();

            // 3. Retry Onboarding Sync if dirty (MongoDB)
            const dirtyFlag = await AsyncStorage.getItem('settings_dirty');
            if (dirtyFlag === 'true') {
                setSyncStatus('Finalizing cloud setup...');
                const saved = await AsyncStorage.getItem('app_settings');
                if (saved) {
                    const currentSettings = JSON.parse(saved);
                    try {
                        await SyncService.createAndUploadEvent(
                            'SETTINGS_UPDATED',
                            { settings: currentSettings }
                        );
                        await AsyncStorage.setItem('settings_dirty', 'false');
                        setIsSettingsDirty(false);
                    } catch (e) {
                        console.warn('[Sync] Onboarding retry failed:', e.message);
                    }
                }
            }

            setSyncStatus('Ready');
            const time = await AsyncStorage.getItem('last_synced_timestamp');
            if (time) setLastEventSyncTime(time);

            return true;
        } catch (error) {
            console.error('Manual Sync Error:', error);
            setSyncStatus('Sync Error');
            return false;
        } finally {
            setIsUploading(false);
            if (isManual) setLoading(false);
            checkQueueStatus().catch(error => {
                console.error('Upload queue refresh failed:', error);
            });
        }
    };

    useEffect(() => {
        const initializeSettings = async () => {
            setLoading(true);
            await loadSettings();
            await loadSyncTime();
            try {
                await checkQueueStatus();
            } catch (error) {
                console.error('Initial upload queue check failed:', error);
            }

            // Initial Sync: Blocking if user is logged in
            if (user && user.id) {
                console.log('[SettingsContext] Initializing blocking sync...');
                await syncAllData(false);
            }

            setLoading(false);
        };

        initializeSettings();

        const intervalId = setInterval(() => {
            console.log('[AutoSync] Triggering periodic sync...');
            syncAllData(false);
        }, 1 * 60 * 1000);

        return () => clearInterval(intervalId);
    }, [user]);

    const ensurePortableSettings = async (s) => {
        if (s.store?.logo && s.store.logo.startsWith('file://')) {
            try {
                const base64 = await FileSystem.readAsStringAsync(s.store.logo, { encoding: 'base64' });
                const mime = s.store.logo.endsWith('.png') ? 'image/png' : 'image/jpeg';
                return {
                    ...s,
                    store: { ...s.store, logo: `data:${mime};base64,${base64}` }
                };
            } catch (e) {
                console.warn('[SettingsContext] Portability conversion failed:', e);
            }
        }
        return s;
    };

    const updateSettings = (section, updates) => {
        setSettings(prev => {
            const newSettings = {
                ...prev,
                [section]: {
                    ...prev[section],
                    ...updates
                }
            };
            AsyncStorage.setItem('app_settings', JSON.stringify(newSettings));

            (async () => {
                const portable = await ensurePortableSettings(newSettings);
                const { SyncService, EventTypes } = require('../services/OneWaySyncService');
                try {
                    await SyncService.createAndUploadEvent(EventTypes.SETTINGS_UPDATED, { settings: portable });
                    await AsyncStorage.setItem('settings_dirty', 'false');
                    setIsSettingsDirty(false);
                } catch (err) {
                    console.log('Background settings sync failed (Keep Dirty):', err.message);
                    await AsyncStorage.setItem('settings_dirty', 'true');
                    setIsSettingsDirty(true);
                }
            })();

            return newSettings;
        });
    };

    const [isLogoUploading, setIsLogoUploading] = useState(false);

    const saveFullSettings = async (fullSettings) => {
        setIsUploading(true);
        try {
            const updated = { ...fullSettings, lastUpdatedAt: new Date() };

            // 1. Instant Local Update
            setSettings(updated);
            await AsyncStorage.setItem('app_settings', JSON.stringify(updated));

            // 2. Fire-and-forget Cloud Sync (Keep tracking status via isUploading)
            (async () => {
                try {
                    if (user && user.id) {
                        const isNewLogo = updated.store?.logo && (
                            updated.store.logo.startsWith('file://') ||
                            updated.store.logo.startsWith('data:image')
                        );
                        if (isNewLogo) setIsLogoUploading(true);
                        const portable = await ensurePortableSettings(updated);
                        const { SyncService, EventTypes } = require('../services/OneWaySyncService');
                        await SyncService.createAndUploadEvent(EventTypes.SETTINGS_UPDATED, { settings: portable });
                        setIsLogoUploading(false);
                        console.log('[SettingsContext] Cloud sync completed.');
                    }
                } catch (err) {
                    console.warn('[SettingsContext] Background Cloud Sync Info:', err.message);
                } finally {
                    setIsUploading(false);
                    setIsLogoUploading(false);
                }
            })();

            // 3. Trigger secondary hooks
            setTimeout(() => {
                triggerAutoSave().catch(e => console.warn('AutoSave Warning:', e));
            }, 50);

            return true;
        } catch (error) {
            console.error('Failed to save settings locally', error);
            setIsUploading(false);
            setIsLogoUploading(false);
            throw error;
        }
    };

    const forceResync = async () => {
        const currentQueueLen = await checkQueueStatus();
        if (currentQueueLen > 0) {
            Alert.alert("Cannot Re-sync Now", `You have ${currentQueueLen} items pending upload. Please wait for them to finish uploading to avoid data loss.`);
            return false;
        }

        setLoading(true);
        setSyncStatus('Resetting sync state...');
        setIsUploading(true);

        try {
            const { SyncService } = require('../services/OneWaySyncService');
            console.log('[SettingsContext] Forcing Re-sync...');
            await SyncService.resetSyncState();
            await syncAllData(false);
            return true;
        } catch (error) {
            console.error('Force Resync Error:', error);
            setSyncStatus('Error: ' + error.message);
            return false;
        } finally {
            setIsUploading(false);
            setLoading(false);
        }
    };

    const resetOnboarding = async () => {
        try {
            const updated = { ...settings, onboardingCompletedAt: null };
            setSettings(updated);
            await AsyncStorage.setItem('app_settings', JSON.stringify(updated));
            Alert.alert("Reset Complete", "Onboarding status has been reset. Restart the app or navigate back to see the onboarding screen.");
            return true;
        } catch (error) {
            console.error('Failed to reset onboarding', error);
            return false;
        }
    };

    const syncToCloud = async () => {
        if (!user || !user.id) {
            Alert.alert("Cloud Backup", "Please sign in with your account to enable cloud backup.");
            return false;
        }
        setIsUploading(true);
        try {
            const { SyncService } = require('../services/OneWaySyncService');
            const result = await SyncService.uploadCurrentSnapshotToMongo();
            return result.success === true;
        } catch (error) {
            console.error('Cloud Backup Error:', error);
            return false;
        } finally {
            setIsUploading(false);
        }
    };

    return (
        <SettingsContext.Provider value={{
            settings,
            updateSettings,
            saveFullSettings,
            resetOnboarding,
            syncAllData,
            syncToCloud,
            forceResync,
            lastEventSyncTime,
            syncStatus,
            loading,
            queueLength,
            isUploading,
            isLogoUploading,
            checkQueueStatus
        }}>
            {children}
        </SettingsContext.Provider>
    );
};
