import { defineFixture } from '../../component-fixtures/component-fixture'
import { getDefaultSettings } from '../../../../shared/orca-profiles/constants'
import { MonthlySpendCapsSection } from './MonthlySpendCapsSection'

export const withCodexCap = defineFixture({
  width: 640,
  store: {
    settings: { ...getDefaultSettings('/fixture'), monthlySpendCapsUsd: { codex: 50 } }
  },
  render: () => <MonthlySpendCapsSection />
})
