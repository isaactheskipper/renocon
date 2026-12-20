import Header from '../components/Header'
import Hero from '../components/Hero'
import About from '../components/About'
import ProjectsGallery from '../components/ProjectsGallery'
import Services from '../components/Services'
import Craftsmanship from '../components/Craftsmanship'
import EnquiryFooter from '../components/EnquiryFooter'

// The completed homepage — composition kept exactly as approved.
export default function HomePage() {
  return (
    <div className="site">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className="frame">
        <Header overlay />
        <main id="main" tabIndex={-1}>
          <Hero />
          <About />
          <ProjectsGallery />
          <Services />
          <Craftsmanship />
        </main>
        <EnquiryFooter />
      </div>
    </div>
  )
}
