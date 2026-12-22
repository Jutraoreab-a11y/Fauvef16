import type { ReactNode } from 'react';
import './globals.css';

export const metadata = {
  title: 'FauveF16 · Créez vos vêtements en 3D',
  description: 'Choisissez un modèle, changez les couleurs et les tissus, envoyez le dossier à votre usine.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr" style={{ colorScheme: 'dark' }}>
      <body
        className="bg-[#0B0D10] text-[#E6E8EC] antialiased"
        style={{ margin: 0 }}
      >
        {/* Première visite : la présentation du produit, une seule fois. */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(!localStorage.getItem("fauve_vu")){if(localStorage.length===0&&!location.search&&!location.hash&&location.pathname==="/")location.replace("/accueil");else localStorage.setItem("fauve_vu","1")}}catch(e){}` }} />
        {children}
      </body>
    </html>
  );
}
