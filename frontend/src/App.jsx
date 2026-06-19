import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import PrivateRoute from './components/PrivateRoute';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import TreePage from './pages/TreePage';
import SharedTreePage from './pages/SharedTreePage';
import BranchPage from './pages/BranchPage';

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Navigate to="/dashboard" />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />

          {/* Ruta PÚBLICA para árboles compartidos */}
          <Route path="/share/:shareToken" element={<SharedTreePage />} />
          <Route path="/branch/:token" element={<BranchPage />} />

          {/* Rutas privadas (requieren login) */}
          <Route
            path="/dashboard"
            element={
              <PrivateRoute>
                <Dashboard />
              </PrivateRoute>
            }
          />
          <Route
            path="/tree/:treeId"
            element={
              <PrivateRoute>
                <TreePage />
              </PrivateRoute>
            }
          />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
