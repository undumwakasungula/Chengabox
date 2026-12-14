<?php

$baseUrl = rtrim(getenv('CHENGA_BASE_URL') ?: 'http://127.0.0.1:3000', '/');
$apiKey = getenv('CHENGA_API_KEY');

if (!$apiKey) {
    throw new RuntimeException('Set CHENGA_API_KEY to the test key printed by Chenga.');
}

function requestJson(string $method, string $path, ?array $payload = null): array
{
    global $baseUrl, $apiKey;

    $headers = [
        'Authorization: Bearer ' . $apiKey,
        'Accept: application/json',
    ];
    $content = '';
    if ($payload !== null) {
        $headers[] = 'Content-Type: application/json';
        $content = json_encode($payload, JSON_THROW_ON_ERROR);
    }

    $context = stream_context_create([
        'http' => [
            'method' => $method,
            'header' => implode("\r\n", $headers),
            'content' => $content,
            'ignore_errors' => true,
            'timeout' => 10,
        ],
    ]);

    $raw = file_get_contents($baseUrl . $path, false, $context);
    if ($raw === false) {
        throw new RuntimeException('Could not connect to the local Chenga server.');
    }

    $result = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
    if (($result['status'] ?? '') === 'error') {
        throw new RuntimeException($result['code'] . ': ' . $result['message']);
    }
    return $result['data'];
}

$created = requestJson('POST', '/v1/payments', [
    'amount' => 5000,
    'currency' => 'MWK',
    'phone' => '0991230000',
    'network' => 'airtel',
    'reference' => 'php-example-' . time(),
]);
echo "Created:\n";
print_r($created);

sleep(4);
$verified = requestJson('GET', '/v1/payments/' . rawurlencode($created['id']));
echo "Verified:\n";
print_r($verified);
