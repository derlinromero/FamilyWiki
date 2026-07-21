import axios from 'axios'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';

const api = axios.create({
    baseURL: API_URL,
    headers: {
        'Content-Type': 'application/json',
    },
});

// Interceptor para agregar el token a todas las peticiones
api.interceptors.request.use((config) => {
    const token = localStorage.getItem('token');
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config
});

// ================================================================================
// AUTH
// ================================================================================
export const register = (email, password) =>
    api.post('/auth/register', { email, password });

export const login = (email, password) =>
    api.post('/auth/login', { email, password });

export const getMe = () =>
    api.get('auth/me');

// ================================================================================
// TREES
// ================================================================================
export const getTrees = () =>
    api.get('/trees');

export const createTree = (name) =>
    api.post('/trees', { name });

export const getTree = (treeId, name) =>
    api.get(`/trees/${treeId}`, { name });

export const updateTree = (treeId, name) =>
    api.put(`/trees/${treeId}`, { name });

export const deleteTree = (treeId) =>
    api.delete(`/trees/${treeId}`);

export const setTreeRoot = (treeId, rootPersonId) =>
    api.put(`/trees/${treeId}/root`, { root_person_id: rootPersonId });

export const setTreeFounders = (treeId, founderPerson1Id, founderPerson2Id = null) =>
    api.put(`/trees/${treeId}/founders`, {
        founder_person_1_id: founderPerson1Id,
        founder_person_2_id: founderPerson2Id,
    });

export const getTreeBranches = (treeId) =>
    api.get(`/trees/${treeId}/branches`);

export const createOrRegenerateBranchLink = (treeId, rootPersonId) =>
    api.post(`/trees/${treeId}/branches/${rootPersonId}/link`);

export const lockBranchLink = (treeId, rootPersonId) =>
    api.post(`/trees/${treeId}/branches/${rootPersonId}/lock`);

export const unlockBranchLink = (treeId, rootPersonId) =>
    api.post(`/trees/${treeId}/branches/${rootPersonId}/unlock`);

export const exportTreeAsText = (treeId) =>
    api.get(`/trees/${treeId}/export.txt`, { responseType: 'blob' });

// ================================================================================
// PERSONS
// ================================================================================
export const getTreePersons = (treeId) =>
    api.get(`/trees/${treeId}/persons`);

export const createPerson = (treeId, personData) =>
    api.post(`/trees/${treeId}/persons`, personData);

export const createChildForPerson = (treeId, baseParentId, childData) =>
    api.post(`/trees/${treeId}/persons/${baseParentId}/children`, childData);

export const updatePerson = (treeId, personId, personData) =>
    api.put(`/trees/${treeId}/persons/${personId}`, personData);

export const deletePerson = (treeId, personId) =>
    api.delete(`/trees/${treeId}/persons/${personId}`);

// ================================================================================
// SHARE
// ================================================================================
export const getSharedTree = (shareToken) =>
    api.get(`/share/${shareToken}`);

export const getPublicBranch = (token) =>
    api.get(`/branches/${token}`);

export const saveBranchDraft = (token, payload) =>
    api.put(`/branches/${token}/draft`, payload);

export const getBranchPreview = (token) =>
    api.get(`/branches/${token}/preview`);

export const publishBranch = (token) =>
    api.post(`/branches/${token}/publish`);

export default api;
