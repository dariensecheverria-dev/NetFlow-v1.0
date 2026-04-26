import React, { createContext, useContext, useState, useEffect } from 'react';
import { User, Role } from '../types';
import { auth, db } from '../firebase';
import { onAuthStateChanged, signOut, signInWithEmailAndPassword, sendPasswordResetEmail, createUserWithEmailAndPassword } from 'firebase/auth';
import { doc, getDoc, setDoc, collection, query, where, getDocs, limit, deleteDoc } from 'firebase/firestore';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  loginWithUsername: (username: string, password: string) => Promise<void>;
  resetPassword: (emailOrUsername: string) => Promise<void>;
  logout: () => Promise<void>;
  simulatedRole: Role | null;
  setSimulatedRole: (role: Role | null) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [simulatedRole, setSimulatedRole] = useState<Role | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        try {
          const userDocRef = doc(db, 'users', firebaseUser.uid);
          const userDoc = await getDoc(userDocRef);
          
          if (userDoc.exists()) {
            const data = userDoc.data();
            let needsUpdate = false;
            const updates: any = {};
            
            if (!data.role) { updates.role = 'cashier'; needsUpdate = true; }
            if (data.isActive === undefined) { updates.isActive = true; needsUpdate = true; }
            if (!data.name) { updates.name = data.email?.split('@')[0] || firebaseUser.email?.split('@')[0] || 'Usuario'; needsUpdate = true; }
            if (!data.uid) { updates.uid = firebaseUser.uid; needsUpdate = true; }
            if (!data.email) { updates.email = firebaseUser.email; needsUpdate = true; }

            if (needsUpdate) {
              try {
                setDoc(userDocRef, updates, { merge: true }).catch(e => console.error('Failed to auto-correct user profile', e));
                setUser({ id: firebaseUser.uid, ...data, ...updates } as User);
              } catch (e) {
                console.error('Failed to auto-correct user profile', e);
                setUser({ id: firebaseUser.uid, ...data, ...updates } as User);
              }
            } else {
              setUser({ id: firebaseUser.uid, ...data } as User);
            }
          } else {
            // Check if there's a user with this email but different UID (orphaned profile)
            if (firebaseUser.email) {
              const usersRef = collection(db, 'users');
              const q = query(usersRef, where('email', '==', firebaseUser.email.toLowerCase().trim()), limit(1));
              const querySnapshot = await getDocs(q);
              
              if (!querySnapshot.empty) {
                const oldDoc = querySnapshot.docs[0];
                const oldData = oldDoc.data();
                
                // Migrate profile to new UID
                const migratedUser = {
                  ...oldData,
                  uid: firebaseUser.uid
                };
                
                setDoc(userDocRef, migratedUser).catch(console.error);
                // Optionally delete old document if ID was different
                if (oldDoc.id !== firebaseUser.uid) {
                  deleteDoc(doc(db, 'users', oldDoc.id)).catch(console.error);
                }
                
                setUser({ id: firebaseUser.uid, ...oldData, uid: firebaseUser.uid } as unknown as User);
                setLoading(false);
                return;
              }
            }

            // Bootstrap master account if it's the developer email
            if (firebaseUser.email?.toLowerCase() === 'dariensecheverria@gmail.com') {
              const newUser: Omit<User, 'id'> & { uid: string } = {
                uid: firebaseUser.uid,
                username: 'master',
                name: 'Master Admin',
                email: firebaseUser.email,
                role: 'master',
                isActive: true,
                requiresPasswordChange: false
              };
              setDoc(userDocRef, newUser).catch(console.error);
              setUser({ id: firebaseUser.uid, ...newUser } as User);
            } else {
              await signOut(auth);
              setUser(null);
            }
          }
        } catch (error: any) {
          console.error("Error fetching user data in onAuthStateChanged:", error);
          if (error.code === 'permission-denied' || (error.message && error.message.includes('permission-denied')) || (error.message && error.message.includes('Missing or insufficient permissions'))) {
            console.error("Permission denied for user:", firebaseUser.uid);
          }
          setUser(null);
        }
      } else {
        setUser(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const loginWithUsername = async (username: string, password: string) => {
    try {
      let emailToUse = username.toLowerCase().trim();
      const cleanUsername = username.toLowerCase().trim();
      
      // If it's not an email, lookup the user by username
      if (!cleanUsername.includes('@')) {
        if (!cleanUsername) {
          throw new Error("Usuario o contraseña incorrecto");
        }
        const usersRef = collection(db, 'users');
        const q = query(usersRef, where('username', '==', cleanUsername), limit(1));
        const querySnapshot = await getDocs(q);
        
        if (querySnapshot.empty) {
          throw new Error("Usuario o contraseña incorrecto");
        }
        
        emailToUse = querySnapshot.docs[0].data().email;
      }
      
      let userCredential;
      try {
        userCredential = await signInWithEmailAndPassword(auth, emailToUse, password);
      } catch (signInError: any) {
        // If it's the master user and the account might not exist, try creating it
        if (emailToUse === 'dariensecheverria@gmail.com' && 
            (signInError.code === 'auth/invalid-credential' || signInError.code === 'auth/user-not-found')) {
          try {
            userCredential = await createUserWithEmailAndPassword(auth, emailToUse, password);
          } catch (createError: any) {
            if (createError.code === 'auth/email-already-in-use') {
              // Account exists, so the password was just wrong
              throw new Error("Usuario o contraseña incorrecto");
            }
            throw createError;
          }
        } else {
          throw signInError;
        }
      }
      
      const userDocRef = doc(db, 'users', userCredential.user.uid);
      
      let userDoc;
      try {
        userDoc = await getDoc(userDocRef);
      } catch (err: any) {
        console.error("Error fetching user doc after sign in:", err);
        if (err.code === 'permission-denied' || (err.message && err.message.includes('permission-denied')) || (err.message && err.message.includes('Missing or insufficient permissions'))) {
          throw new Error("Error de permisos al acceder a tu perfil. Contacta al administrador.");
        }
        throw err;
      }
      
      if (!userDoc.exists()) {
        // Try to find by email before giving up
        if (userCredential.user.email) {
          const usersRef = collection(db, 'users');
          const q = query(usersRef, where('email', '==', userCredential.user.email.toLowerCase().trim()), limit(1));
          const querySnapshot = await getDocs(q);
          
          if (!querySnapshot.empty) {
            const oldDoc = querySnapshot.docs[0];
            const oldData = oldDoc.data();
            
            // Migrate profile to new UID
            const migratedUser = {
              ...oldData,
              uid: userCredential.user.uid
            };
            
            await setDoc(userDocRef, migratedUser);
            if (oldDoc.id !== userCredential.user.uid) {
              await deleteDoc(doc(db, 'users', oldDoc.id));
            }
            
            setUser({ id: userCredential.user.uid, ...oldData, uid: userCredential.user.uid } as unknown as User);
            return;
          }
        }

        if (userCredential.user.email?.toLowerCase() === 'dariensecheverria@gmail.com') {
          const newUser: Omit<User, 'id'> & { uid: string } = {
            uid: userCredential.user.uid,
            username: 'master',
            name: 'Master Admin',
            email: userCredential.user.email,
            role: 'master',
            isActive: true,
            requiresPasswordChange: false
          };
          await setDoc(userDocRef, newUser);
          setUser({ id: userCredential.user.uid, ...newUser } as User);
          return;
        }
        await signOut(auth);
        throw new Error("El usuario existe pero su perfil de base de datos está incompleto. Por favor, pide al administrador que elimine y vuelva a crear este usuario.");
      }
      
      const userData = userDoc.data() as User;
      if (userData.isActive === false) {
        await signOut(auth);
        throw new Error("Esta cuenta está desactivada. Contacta al administrador.");
      }

      setUser({ id: userCredential.user.uid, ...userData });
    } catch (error: any) {
      console.error("Error signing in details:", {
        code: error.code,
        message: error.message,
        username,
        emailAttempted: error.email || 'unknown'
      });
      
      if (error.code === 'auth/invalid-credential' || error.code === 'auth/user-not-found' || error.code === 'auth/wrong-password' || error.code === 'auth/invalid-email') {
        throw new Error("Usuario o contraseña incorrecto");
      }
      
      if (error.code === 'permission-denied' || (error.message && error.message.includes('permission-denied')) || (error.message && error.message.includes('Missing or insufficient permissions'))) {
        throw new Error("Error de permisos. Contacta al administrador.");
      }
      
      throw error;
    }
  };

  const resetPassword = async (emailOrUsername: string) => {
    try {
      let emailToUse = emailOrUsername;
      
      if (!emailOrUsername.includes('@')) {
        if (!emailOrUsername) {
          throw new Error("Usuario no encontrado");
        }
        const usersRef = collection(db, 'users');
        const q = query(usersRef, where('username', '==', emailOrUsername), limit(1));
        const querySnapshot = await getDocs(q);
        
        if (querySnapshot.empty) {
          throw new Error("Usuario no encontrado");
        }
        
        emailToUse = querySnapshot.docs[0].data().email;
      }
      
      await sendPasswordResetEmail(auth, emailToUse);
    } catch (error: any) {
      console.error("Error resetting password:", error);
      throw error;
    }
  };

  const logout = async () => {
    try {
      setSimulatedRole(null); // Clear simulation on logout
      await signOut(auth);
    } catch (error) {
      console.error("Error signing out:", error);
    }
  };

  const effectiveUser = user ? { ...user, role: simulatedRole || user.role } : null;

  return (
    <AuthContext.Provider value={{ user: effectiveUser, loading, loginWithUsername, resetPassword, logout, simulatedRole, setSimulatedRole }}>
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
