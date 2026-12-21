import Header from '../components/Header'
import EnquiryFooter from '../components/EnquiryFooter'
import ContactIntro from '../components/contact/ContactIntro'
import ContactForm from '../components/contact/ContactForm'

// Contact page — two editorial sections followed by the shared enquiry /
// footer composition. `page="contact"` keeps the shared Header and footer
// navigation route-aware; the footer may use the compact variant on this page.
export default function ContactPage() {
  return (
    <div className="site">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className="frame">
        <Header page="contact" />
        <main id="main" tabIndex={-1}>
          <ContactIntro />
          <ContactForm />
        </main>
        <EnquiryFooter page="contact" compact />
      </div>
    </div>
  )
}
