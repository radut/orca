import { defineFixture } from '../../../component-fixtures/component-fixture'
import { NotificationContextWindowAlertRow } from './NotificationContextWindowAlertRow'

export const atDefault = defineFixture({
  width: 560,
  render: () => (
    <div className="bg-background px-4">
      <NotificationContextWindowAlertRow percent={80} disabled={false} onChange={() => {}} />
    </div>
  )
})
