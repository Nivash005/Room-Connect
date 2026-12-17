import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { CreateRoomPage } from '@/pages/CreateRoomPage';
import { JoinRoomPage } from '@/pages/JoinRoomPage';
import { LandingPage } from '@/pages/LandingPage';
import { RoomClosedPage } from '@/pages/RoomClosedPage';

describe('ConnectRoom Web UI', () => {
  it('renders LandingPage with Create and Join actions', () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );
    expect(screen.getByText(/Create Private Room/i)).toBeInTheDocument();
    expect(screen.getByText(/Join with Room Code/i)).toBeInTheDocument();
  });

  it('renders CreateRoomPage form inputs', () => {
    render(
      <MemoryRouter>
        <CreateRoomPage />
      </MemoryRouter>
    );
    expect(screen.getByLabelText(/Your Display Name/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create Room/i })).toBeInTheDocument();
  });

  it('renders JoinRoomPage form inputs', () => {
    render(
      <MemoryRouter>
        <JoinRoomPage />
      </MemoryRouter>
    );
    expect(screen.getByLabelText(/Room Code/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Your Display Name/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Request Access/i })).toBeInTheDocument();
  });

  it('renders RoomClosedPage confirmation', () => {
    render(
      <MemoryRouter>
        <RoomClosedPage />
      </MemoryRouter>
    );
    expect(screen.getByText(/Room Closed & Wiped/i)).toBeInTheDocument();
  });
});
