import {createClient} from
  'https://esm.sh/@supabase/supabase-js@2';

const db = createClient(
  'https://blvwmyhxomhjbksnrqzy.supabase.co',
  'sb_publishable_oG0HIPDTRKBBYVvDuTICJA_NTf9FSY5'
);

let socket;
let verifiedToken = null;
let verifiedSocketId = null;

async function connect() {
  const {data, error} = await db.auth.getSession();

  if (error || !data.session)
    throw new Error('Please sign in to play rated games.');

  if (!socket) {
    socket = window.io({autoConnect:false});

    socket.on('disconnect', () => {
      verifiedToken = null;
      verifiedSocketId = null;
    });
  }

  if (!socket.connected) {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        socket.off('connect', ready);
        reject(new Error('Could not connect to chess server.'));
      }, 10000);

      function ready() {
        clearTimeout(timer);
        resolve();
      }

      socket.once('connect', ready);
      socket.connect();
    });
  }

  if (
    socket.connected &&
    socket.id === verifiedSocketId &&
    data.session.access_token === verifiedToken &&
    Number(data.session.expires_at) * 1000 > Date.now() + 30000
  ) {
    return socket;
  }

  const connectionId = socket.id;

  const reply = await socket.timeout(10000).emitWithAck(
    'identify',
    {accessToken:data.session.access_token}
  );

  if (!reply.ok)
    throw new Error(reply.error || 'Login verification failed.');

  if (!socket.connected || socket.id !== connectionId)
    throw new Error('Connection changed. Please retry.');

  verifiedToken = data.session.access_token;
  verifiedSocketId = connectionId;

  return socket;
}

export async function ratedAction(event, payload = {}) {
  const connection = await connect();

  return connection.timeout(45000).emitWithAck(
    event, payload
  );
}

export async function getComputerRating() {
  const {data:auth} = await db.auth.getUser();

  if (!auth.user)
    throw new Error('Please sign in first.');

  const {data, error} = await db
    .from('computer_ratings')
    .select('rating,games_played,wins,losses,draws')
    .eq('user_id', auth.user.id)
    .maybeSingle();

  if (error) throw error;

  return data || {
    rating:1200,
    games_played:0,
    wins:0,
    losses:0,
    draws:0
  };
}
