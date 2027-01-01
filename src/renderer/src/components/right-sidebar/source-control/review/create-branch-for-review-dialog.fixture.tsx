import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { CreateBranchForReviewDialog } from './create-branch-for-review-dialog'

const state = {
  fromBranch: 'main',
  suggestedName: 'move-settings-into-tabs',
  error: null,
  pending: false
}

export const suggested = defineFixture({
  width: 520,
  render: () => (
    <CreateBranchForReviewDialog
      state={state}
      reviewLabel="pull request"
      onCancel={() => {}}
      onConfirm={() => {}}
    />
  )
})

export const nameTaken = defineFixture({
  width: 520,
  render: () => (
    <CreateBranchForReviewDialog
      state={{ ...state, error: 'A branch named move-settings-into-tabs already exists.' }}
      reviewLabel="merge request"
      onCancel={() => {}}
      onConfirm={() => {}}
    />
  )
})
