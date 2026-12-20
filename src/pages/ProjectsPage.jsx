import Header from '../components/Header'
import EnquiryFooter from '../components/EnquiryFooter'
import ProjectsGallery from '../components/projects/ProjectsGallery'

// Projects page — dense, photography-first masonry gallery with the shared
// enquiry / footer composition below it.
export default function ProjectsPage() {
  return (
    <div className="site site--projects">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className="frame frame--projects">
        <Header page="projects" dark />
        <main id="main" tabIndex={-1}>
          <ProjectsGallery />
        </main>
        <EnquiryFooter page="projects" />
      </div>
    </div>
  )
}
