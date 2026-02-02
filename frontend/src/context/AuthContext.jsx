import { createContext, useState, useContext, useEffect, Children } from "react";
import { login as apiLogin, register as apiRegister, getMe } from "../services/api";

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        // Al cargar la app, verifica si hay un token guardado
        const token = localStorage.getItem('token');
        if (token) {
            loadUser();
        } else {
            setLoading(false);
        }
    }, []);

    const loadUser = async () => {
        try {
            const response = await getMe();
            setUser(response.data);
        } catch (error) {
            console.error('Error loading user: ', error);
            logout();
        } finally {
            setLoading(false);
        }
    };

    const login = async (email, password) => {
        const response = await apiLogin(email, password);
        const { access_token } = response.data;
        localStorage.setItem('token', access_token);
        await loadUser();
    };

    const register = async (email, password) => {
        const response = await apiRegister(email, password);
        const { access_token } = response.data;
        localStorage.setItem('token', access_token);
        await loadUser();
    };

    const logout = () => {
        localStorage.removeItem('token');
        setUser(null);
    };

    return (
        <AuthContext.Provider value={{ user, login, register, logout, loading }}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth debe usarse dentro de un AuthProvider')
    }
    return context;
};