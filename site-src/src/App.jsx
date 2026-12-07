import Nav from './components/Nav.jsx';
import Hero from './components/Hero.jsx';
import Footer from './components/Footer.jsx';
import { Why, What, How, Screens, Install, Privacy, Faq, Cta } from './components/Sections.jsx';

export default function App() {
  return (
    <>
      <Nav />
      <main>
        <Hero />
        <Why />
        <What />
        <How />
        <Screens />
        <Install />
        <Privacy />
        <Faq />
        <Cta />
      </main>
      <Footer />
    </>
  );
}
