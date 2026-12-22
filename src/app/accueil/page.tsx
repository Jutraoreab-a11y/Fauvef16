import type { Metadata } from 'next';
import catalogue from '../../../public/models/library/catalogue.json';
import { HeroModel } from './HeroModel';
import './accueil.css';

export const metadata: Metadata = {
  title: 'FauveF16 · Créez vos vêtements en 3D, sans savoir coudre',
  description: 'Choisissez un modèle, changez les couleurs et les tissus, puis envoyez un dossier clair à votre usine.',
};

const STEPS = [
  { title: 'Choisissez un modèle', text: 'T-shirt, sweat, bomber, short, jogging ou gant de boxe. Un clic et il apparaît en 3D.', image: '/models/library/textile/bomber-face.webp', alt: 'Bomber zippé vu de face' },
  { title: 'Changez ce que vous voulez', text: 'Cliquez une manche, choisissez un tissu. Ou écrivez simplement « le col en rouge ».', image: '/models/library/equipement/gant-boxe-face.webp', alt: 'Gant de boxe avec un pouce rouge' },
  { title: 'Regardez-le porté', text: 'Le tissu tombe sur un mannequin. Vous voyez où s’arrêtent les manches et le bas.', image: '/models/library/textile/short-combat-face.webp', alt: 'Short de sport à bandes' },
  { title: 'Envoyez à l’usine', text: 'Croquis, mesures, couleurs et pièces à couper partent dans un seul dossier.', image: '/models/library/textile/jogging-face.webp', alt: 'Jogging vu de face' },
];

const PROBLEMS = [
  { topic: 'Ce que vous voulez', title: 'Un vêtement fabriqué comme vous l’imaginez', text: 'Vous avez l’idée et le style. Il manque ce que l’usine demande.', answer: 'vous partez d’un modèle prêt et vous l’ajustez pièce par pièce.' },
  { topic: 'Vos chances seul', title: 'Sans dossier clair, l’usine devine', text: 'Une matière mal décrite ou une poche mal placée, et l’échantillon est raté.', answer: 'matières, mesures et pièces à couper sont écrites dans le dossier.' },
  { topic: 'Le délai', title: 'Des semaines d’allers-retours', text: 'Croquis, corrections, nouvel échantillon, nouvelle attente.', answer: 'vous voyez et corrigez le modèle avant d’écrire à l’usine.' },
  { topic: 'Les sacrifices', title: 'Un modéliste ou un logiciel complexe', text: 'Payer chaque modèle, ou apprendre un outil professionnel.', answer: 'tout se fait dans le navigateur, sans formation.' },
];

const WORDS = [
  ['Patronage', 'Pièces à plat', 'Les morceaux de tissu à couper, avec leurs dimensions.'],
  ['Tech pack', 'Fiche pour l’usine', 'Tout ce que l’atelier doit savoir, sur une page.'],
  ['Tolérance', 'Écart accepté', 'La petite différence permise entre la mesure et le vrai vêtement.'],
  ['Drapé', 'Porté', 'Comment le tissu tombe sur le corps.'],
];

const FILES = ['Croquis face et dos', 'Mesures à plat', 'Pièces à couper, taille réelle', 'Couleurs et tissus', 'Vue 3D'];

export default function AccueilPage() {
  return (
    <div className="home">
      <header className="home-nav">
        <a className="home-brand" href="/accueil">FauveF16</a>
        <nav aria-label="Sections">
          <a href="#etapes">Comment ça marche</a>
          <a href="#modeles">Modèles</a>
          <a href="#dossier">Le dossier</a>
        </nav>
        <a className="home-cta small-cta" href="/?modele=sweat-capuche">Ouvrir le studio</a>
      </header>

      <main>
        <section className="home-hero">
          <h1>Votre vêtement en 3D, avant de le fabriquer</h1>
          <p>Choisissez un modèle, changez les couleurs et les tissus, envoyez le dossier à votre usine.</p>
          <a className="home-cta" href="/?modele=sweat-capuche">Créer mon vêtement</a>
          <HeroModel />
        </section>

        <section className="home-section">
          <h2>Ce qui bloque quand on veut faire fabriquer</h2>
          <ul className="home-problems">
            {PROBLEMS.map((item) => (
              <li key={item.topic}>
                <span>{item.topic}</span>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
                <p className="answer"><strong>Avec FauveF16 :</strong> {item.answer}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="home-section" id="etapes">
          <h2>De l’idée à l’usine, en quatre étapes</h2>
          <ol className="home-steps">
            {STEPS.map((step) => (
              <li key={step.title}>
                <img src={step.image} alt={step.alt} loading="lazy" />
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="home-section words">
          <h2>Pas besoin de connaître les mots du métier</h2>
          <dl>
            {WORDS.map(([jargon, simple, meaning]) => (
              <div key={jargon}>
                <dt><s>{jargon}</s> {simple}</dt>
                <dd>{meaning}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="home-section" id="modeles">
          <h2>Commencez avec un modèle prêt</h2>
          <ul className="home-models">
            {catalogue.pieces.map((piece) => (
              <li key={piece.id}>
                <a href={`/?modele=${piece.id}`}>
                  <img src={`/models/library/${piece.category}/${piece.id}-face.webp`} alt="" loading="lazy" />
                  <strong>{piece.label}</strong>
                  <span>{piece.description}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>

        <section className="home-section file" id="dossier">
          <div>
            <h2>Un seul dossier, rien à réexpliquer</h2>
            <p>Changez une manche dans la 3D : le croquis, les mesures et les pièces à couper changent aussi. L’usine reçoit toujours la bonne version.</p>
          </div>
          <ul>{FILES.map((file) => <li key={file}>{file}</li>)}</ul>
        </section>

        <section className="home-end">
          <h2>Essayez avec votre idée</h2>
          <a className="home-cta" href="/?modele=tshirt-court">Commencer par un t-shirt</a>
        </section>
      </main>
      <footer className="home-foot"><span>FauveF16</span><a href="/">Studio</a></footer>
    </div>
  );
}
