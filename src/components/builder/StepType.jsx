import Picture from '../Picture'
import { ChoiceCard } from './BuilderFields'
import { PROJECT_TYPES } from '../../../shared/builder-schema.js'
import { PROJECT_TYPE_MEDIA } from '../../data/builder'

export default function StepType({ projectType, onChange }) {
  return (
    <div className="step" key="step-1">
      <p className="step__intro">
        Start by telling us about the space. You can configure one service or several in a single
        quotation request.
      </p>
      <div className="step__tiles step__tiles--2" role="radiogroup" aria-label="Project type">
        {PROJECT_TYPES.map((item) => {
          const media = PROJECT_TYPE_MEDIA[item.key]
          return (
            <ChoiceCard
              key={item.key}
              name="project-type"
              value={item.key}
              checked={projectType === item.key}
              onChange={() => onChange(item.key)}
              title={item.label}
              description={item.description}
              media={
                <span className="tile-photo">
                  <Picture slug={media.photo} sizes="(max-width: 1040px) 46vw, 360px" alt={media.alt} eager />
                </span>
              }
            />
          )
        })}
      </div>
    </div>
  )
}
