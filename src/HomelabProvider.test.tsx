import { Modal } from '@mantine/core'
import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderWithProvider } from './test.js'

function Dialog(props: { closeLabel?: string }) {
  return (
    <Modal
      opened
      onClose={() => {}}
      title="Rename list"
      closeButtonProps={
        props.closeLabel ? { 'aria-label': props.closeLabel } : undefined
      }
    >
      <p>The form</p>
    </Modal>
  )
}

describe('HomelabProvider', () => {
  it("names every dialog's close button", () => {
    renderWithProvider(<Dialog />)

    const dialog = screen.getByRole('dialog', { name: 'Rename list' })
    expect(
      within(dialog).getByRole('button', { name: 'Close' }),
    ).toBeInTheDocument()
  })

  it('names it in Spanish', () => {
    renderWithProvider(<Dialog />, { locale: 'es' })

    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeInTheDocument()
  })

  it('lets a dialog name it itself', () => {
    renderWithProvider(<Dialog closeLabel="Done" />)

    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument()
  })
})

describe('stubBrowserApis', () => {
  // jsdom has none, and Mantine's comboboxes call it to bring the selected option into view.
  it('gives elements scrollIntoView', () => {
    expect(() => {
      document.createElement('div').scrollIntoView()
    }).not.toThrow()
  })
})
