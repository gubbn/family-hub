type SupportRequest = {
  email?: unknown
  category?: unknown
  message?: unknown
  source?: unknown
  website?: unknown
}

const allowedCategories = new Set([
  'sign_in',
  'account',
  'billing',
  'technical',
  'suggestion',
  'other',
])

function escapeHtml(value: string) {
  return value.replace(
    /[&<>'"]/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        "'": '&#39;',
        '"': '&quot;',
      })[character] || character,
  )
}

export async function POST(request: Request) {
  const requestOrigin = new URL(request.url).origin
  const suppliedOrigin = request.headers.get('origin')

  if (suppliedOrigin && suppliedOrigin !== requestOrigin) {
    return Response.json({ error: 'Request not allowed.' }, { status: 403 })
  }

  let body: SupportRequest

  try {
    body = (await request.json()) as SupportRequest
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 })
  }

  if (typeof body.website === 'string' && body.website.trim()) {
    return Response.json({ error: 'Request not allowed.' }, { status: 400 })
  }

  const email = typeof body.email === 'string' ? body.email.trim() : ''
  const category =
    typeof body.category === 'string' ? body.category.trim() : ''
  const message = typeof body.message === 'string' ? body.message.trim() : ''
  const source = typeof body.source === 'string' ? body.source.trim() : ''
  if (
    email.length > 320 ||
    !/^\S+@\S+\.\S+$/.test(email) ||
    !allowedCategories.has(category) ||
    !['parent_zone', 'sign_in'].includes(source) ||
    message.length < 10 ||
    message.length > 4000
  ) {
    return Response.json(
      { error: 'Please check the form and try again.' },
      { status: 400 },
    )
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const publicKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()

  if (!supabaseUrl || !publicKey) {
    console.error('Support API is missing Supabase configuration.')
    return Response.json(
      { error: 'Support is temporarily unavailable. Please try again later.' },
      { status: 503 },
    )
  }

  const authorization = request.headers.get('authorization')
  const rpcResponse = await fetch(
    `${supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/submit_support_ticket_v2`,
    {
      method: 'POST',
      headers: {
        apikey: publicKey,
        Authorization: authorization?.startsWith('Bearer ')
          ? authorization
          : `Bearer ${publicKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contact_email: email,
        ticket_category: category,
        ticket_message: message,
        ticket_source: source,
        target_household_id: null,
      }),
      cache: 'no-store',
    },
  )

  if (!rpcResponse.ok) {
    const rpcError = await rpcResponse.text()
    console.error('Save support ticket error:', rpcResponse.status, rpcError)

    const tooMany = rpcError.includes('Too many support requests')
    return Response.json(
      {
        error: tooMany
          ? 'You have sent several requests recently. Please wait before trying again.'
          : 'We could not send your message. Please try again.',
      },
      { status: tooMany ? 429 : 400 },
    )
  }

  const ticketResult = (await rpcResponse.json()) as {
    ticketNumber?: unknown
    householdId?: unknown
  }
  const ticketNumber =
    typeof ticketResult.ticketNumber === 'string'
      ? ticketResult.ticketNumber
      : ''
  const householdId =
    typeof ticketResult.householdId === 'string'
      ? ticketResult.householdId
      : null

  if (!ticketNumber) {
    console.error('Support ticket RPC returned an invalid response.')
    return Response.json(
      { error: 'Your ticket was saved, but confirmation is unavailable.' },
      { status: 502 },
    )
  }
  const brevoApiKey = process.env.BREVO_API_KEY?.trim()
  const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim()
  const notificationEmail = process.env.SUPPORT_NOTIFICATION_EMAIL?.trim()

  if (brevoApiKey && senderEmail && notificationEmail) {
    try {
      const notificationResponse = await fetch(
        'https://api.brevo.com/v3/smtp/email',
        {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'api-key': brevoApiKey,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            sender: {
              name: process.env.BREVO_SENDER_NAME?.trim() || 'Family Hub',
              email: senderEmail,
            },
            to: [{ email: notificationEmail }],
            replyTo: { email },
            subject: `[${ticketNumber}] New Family Hub support request`,
            htmlContent: `
              <h1>New Family Hub support request</h1>
              <p><strong>Ticket:</strong> ${escapeHtml(ticketNumber)}</p>
              <p><strong>From:</strong> ${escapeHtml(email)}</p>
              <p><strong>Category:</strong> ${escapeHtml(category)}</p>
              <p><strong>Source:</strong> ${escapeHtml(source)}</p>
              <p><strong>Family support code:</strong> ${escapeHtml(householdId || 'Not available')}</p>
              <hr />
              <p>${escapeHtml(message).replace(/\n/g, '<br />')}</p>
            `,
          }),
          cache: 'no-store',
        },
      )

      if (!notificationResponse.ok) {
        console.error(
          'Brevo support notification error:',
          notificationResponse.status,
          await notificationResponse.text(),
        )
      }
    } catch (error) {
      console.error('Brevo support notification error:', error)
    }
  } else {
    console.warn(
      'Support ticket saved without email notification. Configure BREVO_API_KEY, BREVO_SENDER_EMAIL and SUPPORT_NOTIFICATION_EMAIL.',
    )
  }

  return Response.json({ ticketNumber, householdId }, { status: 201 })
}
