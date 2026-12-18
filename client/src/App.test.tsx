import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import App from './App';
import * as healthApi from './lib/healthApi';

describe('App foundation shell', () => {
  it('renders SunsetOps branding and live health overview cards', async () => {
    vi.spyOn(healthApi, 'fetchHealthStatus').mockResolvedValue({
      status: 'ok',
      service: 'sunsetops-api',
      version: '0.1.0',
      environment: 'test',
      timestamp: '2026-12-18T12:00:00.000Z',
      uptimeSeconds: 42.5,
      database: {
        status: 'connected',
        readyState: 1,
        name: 'sunsetops',
      },
    });

    render(<App />);

    expect(screen.getByText('Know before you decommission.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Platform Overview' })).toBeInTheDocument();
    expect(await screen.findByText('API & DB Healthy')).toBeInTheDocument();
    expect(screen.getByText('sunsetops-api')).toBeInTheDocument();
  });
});
