import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  Alert,
  Platform,
  Modal,
  FlatList,
  TextInput,
  ActivityIndicator,
  Switch,
  KeyboardAvoidingView,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import * as DocumentPicker from 'expo-document-picker';
import Colors from '@/constants/Colors';
import { useColorScheme } from '@/components/useColorScheme';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import {
  getEmployees,
  createEmployee,
  updateEmployee,
  deleteEmployee,
  getDevices,
  updateDevice,
  uploadDatFile,
} from '@/services/api';

export default function SettingsScreen() {
  const colorScheme = useColorScheme() ?? 'light';
  const colors = Colors[colorScheme];
  const router = useRouter();
  const cardBg = colorScheme === 'dark' ? '#1f2937' : '#fff';
  const inputBg = colorScheme === 'dark' ? '#374151' : '#f3f4f6';

  // Manage Employees state
  const [empModalVisible, setEmpModalVisible] = useState(false);
  const [employees, setEmployees] = useState<any[]>([]);
  const [empLoading, setEmpLoading] = useState(false);
  const [empFormVisible, setEmpFormVisible] = useState(false);
  const [editingEmp, setEditingEmp] = useState<any>(null);
  const [empName, setEmpName] = useState('');
  const [empDeviceId, setEmpDeviceId] = useState('');
  const [empSalary, setEmpSalary] = useState('');
  const [empJoiningDate, setEmpJoiningDate] = useState(new Date().toISOString().slice(0, 10));
  const [empActive, setEmpActive] = useState(true);
  const [empSaving, setEmpSaving] = useState(false);

  // Manage Devices state
  const [devModalVisible, setDevModalVisible] = useState(false);
  const [devices, setDevices] = useState<any[]>([]);
  const [devLoading, setDevLoading] = useState(false);
  const [editingDev, setEditingDev] = useState<any>(null);
  const [devName, setDevName] = useState('');
  const [devIp, setDevIp] = useState('');
  const [devPort, setDevPort] = useState('4370');
  const [devSaving, setDevSaving] = useState(false);
  const [syncUploading, setSyncUploading] = useState(false);

  const loadEmployees = async () => {
    setEmpLoading(true);
    try {
      const data = await getEmployees();
      setEmployees(Array.isArray(data) ? data : []);
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.detail || err.message || 'Failed to load employees');
    }
    setEmpLoading(false);
  };

  const openEmployeesModal = () => {
    setEmpModalVisible(true);
    setEmpFormVisible(false);
    loadEmployees();
  };

  const openAddEmployee = () => {
    setEditingEmp(null);
    setEmpName('');
    setEmpDeviceId('');
    setEmpSalary('0');
    setEmpJoiningDate(new Date().toISOString().slice(0, 10));
    setEmpActive(true);
    setEmpFormVisible(true);
  };

  const openEditEmployee = (emp: any) => {
    setEditingEmp(emp);
    setEmpName(emp.name || '');
    setEmpDeviceId(String(emp.device_user_id || ''));
    setEmpSalary(String(emp.basic_salary ?? 0));
    setEmpJoiningDate(emp.joining_date || new Date().toISOString().slice(0, 10));
    setEmpActive(emp.is_active !== false);
    setEmpFormVisible(true);
  };

  const handleSaveEmployee = async () => {
    if (!empName.trim() || !empDeviceId.trim()) {
      Alert.alert('Validation', 'Name and Biometric Device User ID are required.');
      return;
    }
    setEmpSaving(true);
    try {
      const salaryNum = parseFloat(empSalary) || 0;
      if (editingEmp) {
        await updateEmployee(editingEmp.id, {
          name: empName.trim(),
          device_user_id: empDeviceId.trim(),
          basic_salary: salaryNum,
          is_active: empActive,
        });
      } else {
        await createEmployee({
          name: empName.trim(),
          device_user_id: empDeviceId.trim(),
          basic_salary: salaryNum,
          joining_date: empJoiningDate.trim() || new Date().toISOString().slice(0, 10),
          is_active: empActive,
        });
      }
      setEmpFormVisible(false);
      await loadEmployees();
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.detail || err.message || 'Failed to save employee');
    }
    setEmpSaving(false);
  };

  const handleDeleteEmployee = (emp: any) => {
    Alert.alert(
      'Deactivate Employee',
      `Deactivate ${emp.name} (Device ID: ${emp.device_user_id})?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteEmployee(emp.id);
              await loadEmployees();
            } catch (err: any) {
              Alert.alert('Error', err?.response?.data?.detail || err.message || 'Failed to delete employee');
            }
          },
        },
      ]
    );
  };

  const loadDevices = async () => {
    setDevLoading(true);
    try {
      const data = await getDevices();
      setDevices(Array.isArray(data) ? data : []);
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.detail || err.message || 'Failed to load devices');
    }
    setDevLoading(false);
  };

  const openDevicesModal = () => {
    setDevModalVisible(true);
    setEditingDev(null);
    loadDevices();
  };

  const startEditDevice = (dev: any) => {
    setEditingDev(dev);
    setDevName(dev.device_name || '');
    setDevIp(dev.device_ip || '192.168.0.201');
    setDevPort(String(dev.device_port || 4370));
  };

  const handleSaveDevice = async () => {
    if (!editingDev) return;
    setDevSaving(true);
    try {
      await updateDevice(editingDev.id, {
        device_name: devName.trim() || editingDev.device_name,
        device_ip: devIp.trim() || editingDev.device_ip,
        device_port: parseInt(devPort, 10) || 4370,
      });
      setEditingDev(null);
      await loadDevices();
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.detail || err.message || 'Failed to update device');
    }
    setDevSaving(false);
  };

  const toggleDeviceActive = async (dev: any) => {
    try {
      await updateDevice(dev.id, { is_active: !dev.is_active });
      await loadDevices();
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.detail || err.message || 'Failed to toggle device');
    }
  };

  const handleManualDatUpload = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.length) return;

      const asset = result.assets[0];
      const lowerName = (asset.name || '').toLowerCase();
      if (!lowerName.endsWith('.dat') && !lowerName.endsWith('.txt') && !lowerName.endsWith('.log')) {
        Alert.alert('Invalid File', 'Please select a .dat, .txt, or .log attendance file exported from the biometric machine.');
        return;
      }

      setSyncUploading(true);
      const res = await uploadDatFile({
        uri: asset.uri,
        name: asset.name,
        mimeType: asset.mimeType,
      });
      Alert.alert(
        'Sync Complete',
        `Processed ${asset.name}\nInserted: ${res.inserted ?? 0}\nErrors: ${res.errors ?? 0}`
      );
    } catch (err: any) {
      Alert.alert('Upload Failed', err?.response?.data?.detail || err.message || 'Could not upload attendance file.');
    } finally {
      setSyncUploading(false);
    }
  };

  const handleLogout = async () => {
    Alert.alert(
      'Log Out',
      'Are you sure you want to log out?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log Out',
          style: 'destructive',
          onPress: async () => {
            await SecureStore.deleteItemAsync('token');
            router.replace('/login');
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { backgroundColor: colorScheme === 'dark' ? '#111827' : '#f3f4f6' }]}>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Settings</Text>
      </View>

      <View style={styles.content}>
        <View style={[styles.infoCard, { backgroundColor: cardBg }]}>
          <FontAwesome name="user-md" size={40} color={colors.tint} style={{ marginBottom: 10 }} />
          <Text style={[styles.roleText, { color: colors.text }]}>Logged in as Doctor</Text>
          <Text style={{ color: colors.text, opacity: 0.5 }}>V-Care Hospital Admin</Text>
        </View>

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Actions</Text>

          <TouchableOpacity
            style={[styles.actionRow, { backgroundColor: cardBg }]}
            onPress={openEmployeesModal}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <FontAwesome name="users" size={18} color={colors.text} style={{ width: 25 }} />
              <Text style={{ color: colors.text, fontSize: 16 }}>Manage Employees</Text>
            </View>
            <FontAwesome name="chevron-right" size={14} color={colors.text} style={{ opacity: 0.3 }} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionRow, { backgroundColor: cardBg }]}
            onPress={openDevicesModal}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <FontAwesome name="mobile-phone" size={22} color={colors.text} style={{ width: 25, marginLeft: 2 }} />
              <Text style={{ color: colors.text, fontSize: 16 }}>Manage Devices</Text>
            </View>
            <FontAwesome name="chevron-right" size={14} color={colors.text} style={{ opacity: 0.3 }} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionRow, { backgroundColor: cardBg }]}
            onPress={handleManualDatUpload}
            disabled={syncUploading}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <FontAwesome name="upload" size={18} color={colors.text} style={{ width: 25 }} />
              <Text style={{ color: colors.text, fontSize: 16 }}>
                {syncUploading ? 'Uploading .dat file...' : 'Manual Sync (Upload .dat)'}
              </Text>
            </View>
            {syncUploading ? (
              <ActivityIndicator size="small" color={colors.tint} />
            ) : (
              <FontAwesome name="chevron-right" size={14} color={colors.text} style={{ opacity: 0.3 }} />
            )}
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
          <FontAwesome name="sign-out" size={18} color="white" style={{ marginRight: 10 }} />
          <Text style={styles.logoutText}>Log Out</Text>
        </TouchableOpacity>
      </View>

      {/* Manage Employees Modal */}
      <Modal visible={empModalVisible} animationType="slide" onRequestClose={() => setEmpModalVisible(false)}>
        <KeyboardAvoidingView
          style={[styles.modalContainer, { backgroundColor: colorScheme === 'dark' ? '#111827' : '#f3f4f6' }]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.header, { backgroundColor: cardBg, justifyContent: 'space-between' }]}>
            <TouchableOpacity onPress={() => setEmpModalVisible(false)} style={{ padding: 4 }}>
              <FontAwesome name="close" size={20} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.headerTitle, { color: colors.text }]}>Manage Employees</Text>
            <TouchableOpacity onPress={openAddEmployee} style={[styles.addBtn, { backgroundColor: colors.tint }]}>
              <FontAwesome name="plus" size={14} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '600', marginLeft: 5 }}>Add</Text>
            </TouchableOpacity>
          </View>

          {empFormVisible ? (
            <ScrollView contentContainerStyle={{ padding: 20 }}>
              <Text style={[styles.formHeading, { color: colors.text }]}>
                {editingEmp ? 'Edit Employee' : 'Add New Employee'}
              </Text>
              <Text style={[styles.helperText, { color: colors.text }]}>
                Device User ID must match the User ID enrolled on the V-Care biometric machine.
              </Text>

              <Text style={[styles.label, { color: colors.text }]}>Full Name *</Text>
              <TextInput
                style={[styles.input, { backgroundColor: inputBg, color: colors.text }]}
                value={empName}
                onChangeText={setEmpName}
                placeholder="e.g. Dr. Ayesha"
                placeholderTextColor="#9ca3af"
              />

              <Text style={[styles.label, { color: colors.text }]}>Biometric Device User ID *</Text>
              <TextInput
                style={[styles.input, { backgroundColor: inputBg, color: colors.text }]}
                value={empDeviceId}
                onChangeText={setEmpDeviceId}
                placeholder="e.g. 5"
                placeholderTextColor="#9ca3af"
                keyboardType="default"
              />

              {!editingEmp && (
                <>
                  <Text style={[styles.label, { color: colors.text }]}>Joining Date (YYYY-MM-DD)</Text>
                  <TextInput
                    style={[styles.input, { backgroundColor: inputBg, color: colors.text }]}
                    value={empJoiningDate}
                    onChangeText={setEmpJoiningDate}
                    placeholder="2026-08-01"
                    placeholderTextColor="#9ca3af"
                  />
                </>
              )}

              <Text style={[styles.label, { color: colors.text }]}>Basic Salary (optional)</Text>
              <TextInput
                style={[styles.input, { backgroundColor: inputBg, color: colors.text }]}
                value={empSalary}
                onChangeText={setEmpSalary}
                keyboardType="numeric"
                placeholder="0"
                placeholderTextColor="#9ca3af"
              />

              <View style={styles.switchRow}>
                <Text style={[styles.label, { color: colors.text, marginBottom: 0 }]}>Active</Text>
                <Switch value={empActive} onValueChange={setEmpActive} />
              </View>

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
                <TouchableOpacity
                  style={[styles.formBtn, { backgroundColor: '#6b7280' }]}
                  onPress={() => setEmpFormVisible(false)}
                  disabled={empSaving}
                >
                  <Text style={styles.formBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.formBtn, { backgroundColor: colors.tint }]}
                  onPress={handleSaveEmployee}
                  disabled={empSaving}
                >
                  {empSaving ? <ActivityIndicator color="#fff" /> : <Text style={styles.formBtnText}>Save</Text>}
                </TouchableOpacity>
              </View>
            </ScrollView>
          ) : empLoading ? (
            <ActivityIndicator size="large" color={colors.tint} style={{ marginTop: 40 }} />
          ) : (
            <FlatList
              data={employees}
              keyExtractor={(item) => item.id}
              contentContainerStyle={{ padding: 15 }}
              ListEmptyComponent={
                <Text style={{ textAlign: 'center', color: colors.text, opacity: 0.6, marginTop: 40 }}>
                  No employees found. Tap + Add to create one.
                </Text>
              }
              renderItem={({ item }) => (
                <View style={[styles.listCard, { backgroundColor: cardBg }]}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>{item.name}</Text>
                      {item.is_active === false && (
                        <Text style={styles.inactiveBadge}>Inactive</Text>
                      )}
                    </View>
                    <Text style={{ color: colors.text, opacity: 0.6, marginTop: 2 }}>
                      Device ID: {item.device_user_id}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
                    <TouchableOpacity onPress={() => openEditEmployee(item)} style={{ padding: 6 }}>
                      <FontAwesome name="pencil" size={18} color={colors.tint} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => handleDeleteEmployee(item)} style={{ padding: 6 }}>
                      <FontAwesome name="trash" size={18} color="#ef4444" />
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            />
          )}
        </KeyboardAvoidingView>
      </Modal>

      {/* Manage Devices Modal */}
      <Modal visible={devModalVisible} animationType="slide" onRequestClose={() => setDevModalVisible(false)}>
        <View style={[styles.modalContainer, { backgroundColor: colorScheme === 'dark' ? '#111827' : '#f3f4f6' }]}>
          <View style={[styles.header, { backgroundColor: cardBg, justifyContent: 'space-between' }]}>
            <TouchableOpacity onPress={() => setDevModalVisible(false)} style={{ padding: 4 }}>
              <FontAwesome name="close" size={20} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.headerTitle, { color: colors.text }]}>Manage Devices</Text>
            <TouchableOpacity onPress={loadDevices} style={{ padding: 4 }}>
              <FontAwesome name="refresh" size={18} color={colors.tint} />
            </TouchableOpacity>
          </View>

          {editingDev ? (
            <ScrollView contentContainerStyle={{ padding: 20 }}>
              <Text style={[styles.formHeading, { color: colors.text }]}>Edit Device</Text>
              <Text style={{ color: colors.text, opacity: 0.6, marginBottom: 15 }}>
                Serial No: {editingDev.device_sn}
              </Text>

              <Text style={[styles.label, { color: colors.text }]}>Device Name</Text>
              <TextInput
                style={[styles.input, { backgroundColor: inputBg, color: colors.text }]}
                value={devName}
                onChangeText={setDevName}
              />

              <Text style={[styles.label, { color: colors.text }]}>Device IP</Text>
              <TextInput
                style={[styles.input, { backgroundColor: inputBg, color: colors.text }]}
                value={devIp}
                onChangeText={setDevIp}
                placeholder="192.168.0.201"
                placeholderTextColor="#9ca3af"
              />

              <Text style={[styles.label, { color: colors.text }]}>Port</Text>
              <TextInput
                style={[styles.input, { backgroundColor: inputBg, color: colors.text }]}
                value={devPort}
                onChangeText={setDevPort}
                keyboardType="numeric"
              />

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
                <TouchableOpacity
                  style={[styles.formBtn, { backgroundColor: '#6b7280' }]}
                  onPress={() => setEditingDev(null)}
                  disabled={devSaving}
                >
                  <Text style={styles.formBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.formBtn, { backgroundColor: colors.tint }]}
                  onPress={handleSaveDevice}
                  disabled={devSaving}
                >
                  {devSaving ? <ActivityIndicator color="#fff" /> : <Text style={styles.formBtnText}>Save</Text>}
                </TouchableOpacity>
              </View>
            </ScrollView>
          ) : devLoading ? (
            <ActivityIndicator size="large" color={colors.tint} style={{ marginTop: 40 }} />
          ) : (
            <FlatList
              data={devices}
              keyExtractor={(item) => item.id}
              contentContainerStyle={{ padding: 15 }}
              ListHeaderComponent={
                <Text style={[styles.helperText, { color: colors.text, marginBottom: 12 }]}>
                  Shows biometric machines registered with V-Care, their serial number, IP, and sync status.
                </Text>
              }
              ListEmptyComponent={
                <Text style={{ textAlign: 'center', color: colors.text, opacity: 0.6, marginTop: 40 }}>
                  No biometric devices registered yet.
                </Text>
              }
              renderItem={({ item }) => (
                <View style={[styles.listCard, { backgroundColor: cardBg }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>
                      {item.device_name || 'ZKTeco Device'}
                    </Text>
                    <Text style={{ color: colors.text, opacity: 0.7, marginTop: 2 }}>
                      SN: {item.device_sn}
                    </Text>
                    <Text style={{ color: colors.text, opacity: 0.6, marginTop: 2 }}>
                      IP: {item.device_ip || 'LAN Relay'}:{item.device_port || 4370} • {item.connection_mode}
                    </Text>
                    {item.last_seen_at && (
                      <Text style={{ color: colors.text, opacity: 0.5, fontSize: 12, marginTop: 2 }}>
                        Last seen: {new Date(item.last_seen_at).toLocaleString()}
                      </Text>
                    )}
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 8 }}>
                    <Switch value={item.is_active !== false} onValueChange={() => toggleDeviceActive(item)} />
                    <TouchableOpacity onPress={() => startEditDevice(item)} style={{ padding: 4 }}>
                      <FontAwesome name="pencil" size={16} color={colors.tint} />
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            />
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 15,
    paddingTop: Platform.OS === 'ios' ? 50 : 20,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.1)',
  },
  headerTitle: { fontSize: 18, fontWeight: 'bold' },
  content: { padding: 20 },
  infoCard: {
    alignItems: 'center',
    padding: 30,
    borderRadius: 12,
    marginBottom: 30,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  roleText: { fontSize: 18, fontWeight: 'bold' },
  section: { marginBottom: 30 },
  sectionTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    textTransform: 'uppercase',
    opacity: 0.5,
    marginBottom: 10,
    marginLeft: 5,
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 15,
    marginBottom: 2,
  },
  logoutBtn: {
    flexDirection: 'row',
    backgroundColor: '#ef4444',
    padding: 15,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 20,
  },
  logoutText: { color: 'white', fontWeight: 'bold', fontSize: 16 },
  modalContainer: { flex: 1 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  listCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 15,
    borderRadius: 10,
    marginBottom: 10,
  },
  inactiveBadge: {
    fontSize: 11,
    color: '#ef4444',
    backgroundColor: 'rgba(239,68,68,0.12)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
  },
  formHeading: { fontSize: 18, fontWeight: 'bold', marginBottom: 6 },
  helperText: { fontSize: 13, opacity: 0.7, marginBottom: 14 },
  label: { fontSize: 14, fontWeight: '600', marginBottom: 6, marginTop: 10 },
  input: { borderRadius: 8, padding: 12, fontSize: 15 },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 16,
  },
  formBtn: {
    flex: 1,
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  formBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
});
