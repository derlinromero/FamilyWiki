import { useEffect } from 'react';

const useDocumentTitle = (title) => {
    useEffect(() => {
        if (!title) return;
        document.title = title;
    }, [title]);
};

export default useDocumentTitle;
