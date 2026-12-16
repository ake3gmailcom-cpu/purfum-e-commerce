import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import App from './App'

afterEach(cleanup)

describe('AUREL storefront', () => {
  it('filters the catalog and adds products to the shopping bag', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('tab', { name: 'For him' }))
    expect(screen.getByRole('button', { name: 'View Sauvage Elixir' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'View Libre Eau de Parfum' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Add Sauvage Elixir to bag' }))
    fireEvent.click(screen.getByRole('button', { name: 'Shopping bag, 1 item' }))

    expect(screen.getByRole('dialog', { name: 'Shopping bag' })).toBeTruthy()
    const bag = within(screen.getByRole('dialog', { name: 'Shopping bag' }))
    expect(bag.getByText('Sauvage Elixir')).toBeTruthy()
    expect(bag.getByText('For him')).toBeTruthy()
    expect(bag.getAllByText(/18,900/)).toHaveLength(2)
    fireEvent.click(bag.getByRole('button', { name: 'Increase Sauvage Elixir quantity' }))
    expect(screen.getByRole('button', { name: 'Shopping bag, 2 items' })).toBeTruthy()
    fireEvent.click(bag.getByRole('button', { name: 'Decrease Sauvage Elixir quantity' }))
    expect(screen.getByRole('button', { name: 'Shopping bag, 1 item' })).toBeTruthy()
    fireEvent.click(bag.getByRole('button', { name: 'CHECKOUT' }))
    expect(bag.getByRole('status').textContent).toContain('No payment has been taken')
  })

  it('searches product names, brands, and product notes', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Search products' }))
    fireEvent.change(
      screen.getByPlaceholderText('Search fragrance, skincare, brands...'),
      { target: { value: 'hyaluronic' } },
    )
    fireEvent.click(screen.getByRole('button', { name: 'Show search results' }))

    expect(screen.getByRole('button', { name: 'View Hyaluronic Acid 2% + B5' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'View Sauvage Elixir' })).toBeNull()
  })

  it('switches the main storefront headings to Amharic', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Switch language' }))

    expect(screen.getByText('የውበት ዓለም')).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'ለወንዶች' })).toBeTruthy()
  })

  it('collects an Ethiopia delivery location and keeps unconfigured payment choices disabled', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Sign in or register' }))
    expect(screen.getByRole('textbox', { name: 'City' })).toBeTruthy()
    expect(screen.getByRole('textbox', { name: 'Street / area' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Close account' }))

    fireEvent.click(screen.getByRole('button', { name: 'Add Sauvage Elixir to bag' }))
    fireEvent.click(screen.getByRole('button', { name: 'Shopping bag, 1 item' }))
    expect(screen.getByRole('radio', { name: /Telebirr Provider setup required/ }).hasAttribute('disabled')).toBe(true)
    expect(screen.getByRole('radio', { name: /CBE Birr Provider setup required/ }).hasAttribute('disabled')).toBe(true)
  })

  it('opens the product-grounded assistant and offers voice input', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Open AUREL shopping assistant' }))

    expect(screen.getByRole('dialog', { name: 'AUREL shopping assistant' })).toBeTruthy()
    expect(screen.getByRole('textbox', { name: 'Ask AUREL assistant' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Ask by voice' })).toBeTruthy()
  })
})
