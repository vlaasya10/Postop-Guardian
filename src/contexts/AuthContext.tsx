import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from '../config/firebase';

interface UserData {
  uid: string;
  email: string;
  role: 'patient' | 'doctor';
  name?: string;
  hospital_id?: string;
  surgery_type?: string;
}

interface RegisterProfile {
  hospital_id?: string;
  surgery_type?: string;
}

interface AuthContextType {
  user: UserData | null;
  firebaseUser: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (
    email: string,
    password: string,
    role: 'patient' | 'doctor',
    name: string,
    profile?: RegisterProfile
  ) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const normalizeRole = (value: unknown): 'patient' | 'doctor' | null => {
  const role = String(value || '').trim().toLowerCase();
  if (role === 'patient' || role === 'doctor') return role;
  return null;
};

const pickProfileField = (data: Record<string, any>, ...keys: string[]) => {
  for (const key of keys) {
    const value = data?.[key];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
};

const resolveUserProfile = async (currentUser: User): Promise<UserData> => {
  const uid = currentUser.uid;
  const email = currentUser.email ?? '';
  let mergedProfile: Record<string, any> = {};
  let inferredRole: 'patient' | 'doctor' | null = null;
  let userDocHadRole = false;
  let shouldBackfillUserDoc = false;

  const userDoc = await getDoc(doc(db, 'users', uid));
  if (userDoc.exists()) {
    mergedProfile = userDoc.data() as Record<string, any>;
    inferredRole = normalizeRole(mergedProfile.role);
    userDocHadRole = Boolean(inferredRole);
  }

  if (!inferredRole) {
    const doctorDoc = await getDoc(doc(db, 'doctors', uid));
    if (doctorDoc.exists()) {
      mergedProfile = {
        ...(doctorDoc.data() as Record<string, any>),
        ...mergedProfile,
      };
      inferredRole = 'doctor';
      shouldBackfillUserDoc = true;
    }
  }

  if (!inferredRole) {
    const patientDocByUid = await getDoc(doc(db, 'patients', uid));
    if (patientDocByUid.exists()) {
      mergedProfile = {
        ...(patientDocByUid.data() as Record<string, any>),
        ...mergedProfile,
      };
      inferredRole = 'patient';
      shouldBackfillUserDoc = true;
    }
  }

  if (!inferredRole) {
    const patientSnap = await getDocs(
      query(collection(db, 'patients'), where('userId', '==', uid), limit(1))
    );
    if (!patientSnap.empty) {
      mergedProfile = {
        ...(patientSnap.docs[0].data() as Record<string, any>),
        ...mergedProfile,
      };
      inferredRole = 'patient';
      shouldBackfillUserDoc = true;
    }
  }

  if (!inferredRole) {
    inferredRole = 'patient';
  }

  const resolvedUser: UserData = {
    uid,
    email: String(pickProfileField(mergedProfile, 'email') || email),
    role: inferredRole,
    name: pickProfileField(mergedProfile, 'name'),
    hospital_id: pickProfileField(mergedProfile, 'hospital_id', 'hospitalId'),
    surgery_type: pickProfileField(mergedProfile, 'surgery_type', 'surgeryType'),
  };

  if (shouldBackfillUserDoc || !userDoc.exists() || !userDocHadRole) {
    await setDoc(
      doc(db, 'users', uid),
      {
        email: resolvedUser.email,
        role: resolvedUser.role,
        name: resolvedUser.name || '',
        hospital_id: resolvedUser.hospital_id || null,
        surgery_type: resolvedUser.surgery_type || null,
      },
      { merge: true }
    );
  }

  return resolvedUser;
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserData | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextFirebaseUser) => {
      setFirebaseUser(nextFirebaseUser);

      try {
        if (nextFirebaseUser) {
          try {
            const resolvedUser = await resolveUserProfile(nextFirebaseUser);
            setUser(resolvedUser);
          } catch (err) {
            // eslint-disable-next-line no-console
            console.error('Failed to resolve authenticated user profile:', err);
            setUser({
              uid: nextFirebaseUser.uid,
              email: nextFirebaseUser.email ?? '',
              role: 'patient',
            });
          }
        } else {
          setUser(null);
        }
      } finally {
        setLoading(false);
      }
    });

    return unsubscribe;
  }, []);

  const login = async (email: string, password: string) => {
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('Auth login failed:', err);
      throw err;
    }
  };

  const register = async (
    email: string,
    password: string,
    role: 'patient' | 'doctor',
    name: string,
    profile?: RegisterProfile
  ) => {
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);

    const hospital_id = profile?.hospital_id?.trim();
    const surgery_type = profile?.surgery_type?.trim();

    if (role === 'doctor' && (!hospital_id || !surgery_type)) {
      throw new Error('hospital_id and surgery_type are required for doctor registration');
    }

    const userData = {
      email,
      role,
      name,
      hospital_id: hospital_id || null,
      surgery_type: surgery_type || null,
      createdAt: new Date().toISOString(),
    };
    await setDoc(doc(db, 'users', userCredential.user.uid), userData);

    if (role === 'doctor') {
      await setDoc(
        doc(db, 'doctors', userCredential.user.uid),
        {
          name,
          email,
          hospital_id,
          surgery_type,
          created_at: new Date().toISOString(),
        },
        { merge: true }
      );
    }
  };

  const logout = async () => {
    await signOut(auth);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, firebaseUser, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
