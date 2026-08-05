const SIZE_BY_VARIANT = {
    admin: 'h-[calc(100vh-220px)] min-h-[560px]',
    public: 'h-[calc(100vh-220px)] min-h-[560px]',
    collaboration: 'h-[calc(100vh-210px)] min-h-[460px]',
    branchPublished: 'h-[calc(100vh-110px)] min-h-[520px]',
};

const TreeCanvasFrame = ({ children, variant = 'public', className = '' }) => (
    <div className={`w-full ${SIZE_BY_VARIANT[variant] || SIZE_BY_VARIANT.public} ${className}`}>
        {children}
    </div>
);

export default TreeCanvasFrame;
