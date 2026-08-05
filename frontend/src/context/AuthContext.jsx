import { useCallback, useEffect, useState } from "react";
import { login as apiLogin, register as apiRegister, getMe } from "../services/api";
import { AuthContext } from "./authContext";

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    const logout = useCallback(() => {
        localStorage.removeItem('token');
        setUser(null);
    }, []);

    const loadUser = useCallback(async () => {
        try {
            const response = await getMe();
            setUser(response.data);
        } catch (error) {
            console.error('Error loading user: ', error);
            logout();
        } finally {
            setLoading(false);
        }
    }, [logout]);

    useEffect(() => {
        // Al cargar la app, verifica si hay un token guardado
        const token = localStorage.getItem('token');
        if (token) {
            loadUser();
        } else {
            setLoading(false);
        }
    }, [loadUser]);

    const login = useCallback(async (email, password) => {
        const response = await apiLogin(email, password);
        const { access_token } = response.data;
        localStorage.setItem('token', access_token);
        await loadUser();
    }, [loadUser]);

    const register = useCallback(async (email, password) => {
        const response = await apiRegister(email, password);
        const { access_token } = response.data;
        localStorage.setItem('token', access_token);
    }, []);

    return (
        <AuthContext.Provider value={{ user, login, register, logout, loading }}>
            {children}
        </AuthContext.Provider>
    );
};
