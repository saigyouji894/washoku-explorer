import { useEffect,useRef,type ReactNode } from 'react';

export function Modal({ label,children,onClose }: {label:string;children:ReactNode;onClose:()=>void}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  },[]);
  return <dialog className="overlay" ref={ref} aria-label={label}
    onCancel={event => {event.preventDefault();onClose();}}
    onClick={event => {if(event.target === event.currentTarget)onClose();}}>
    <section className="overlay-inner">
      <header className="overlay-title"><h2>{label}</h2><button type="button" className="icon-button" aria-label="关闭" onClick={onClose}>×</button></header>
      {children}
    </section>
  </dialog>;
}
