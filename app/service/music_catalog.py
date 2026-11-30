"""Small, uncached public YouTube Data API lookups for music discovery."""
from __future__ import annotations

import json
import re
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

API = 'https://www.googleapis.com/youtube/v3/'
CHANNEL_ID = 'UCrKZcyOJVWnJ60zM1XWllNw'


def _request(resource, params, key):
    if not isinstance(key, str) or not 20 <= len(key) <= 256 or not re.fullmatch(r'[A-Za-z0-9_-]+', key):
        raise ValueError('Add a valid YouTube Data API key in Music settings first.')
    url = API + resource + '?' + urlencode({**params, 'key': key})
    try:
        with urlopen(Request(url, headers={'Accept': 'application/json'}), timeout=8) as response:
            data = json.loads(response.read(1_000_001))
        if not isinstance(data, dict) or not isinstance(data.get('items'), list):
            raise ValueError()
        return data
    except HTTPError as error:
        # Never return a URL or request string: it contains the API key.
        reason = 'quota' if error.code == 403 else 'invalid key or API access' if error.code == 400 else 'network'
        raise ValueError(f'YouTube lookup failed ({reason}). Check the API key, enabled Data API, quota and connection.') from None
    except (URLError, TimeoutError, OSError, json.JSONDecodeError, ValueError) as error:
        if isinstance(error, ValueError) and str(error).startswith(('YouTube lookup failed', 'Add a valid')):
            raise
        raise ValueError('YouTube lookup failed. Check the connection and retry.') from None


def search_videos(query, key, channel_only=False):
    if not isinstance(query, str) or not 2 <= len(query.strip()) <= 120 or '\x00' in query:
        raise ValueError('Enter a search phrase from 2 to 120 characters.')
    if type(channel_only) is not bool:
        raise ValueError('Choose a valid search scope.')
    params = {'part': 'snippet', 'type': 'video', 'maxResults': 10, 'q': query.strip()}
    if channel_only:
        params['channelId'] = CHANNEL_ID
    data = _request('search', params, key)
    ids = []
    for row in data['items']:
        try:
            candidate = row['id']['videoId']
            if re.fullmatch(r'[A-Za-z0-9_-]{11}', candidate): ids.append(candidate)
        except (KeyError, TypeError):
            pass
    details = {}
    if ids:
        try:
            info = _request('videos', {'part': 'contentDetails,snippet', 'id': ','.join(ids)}, key)
            for row in info['items']:
                try:
                    duration = row['contentDetails']['duration']
                    match = re.fullmatch(r'PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?', duration)
                    if match:
                        h, m, s = (int(x or 0) for x in match.groups())
                        details[row['id']] = (h * 3600 + m * 60 + s, bool(row.get('liveStreamingDetails')))
                except (KeyError, TypeError, ValueError):
                    pass
        except ValueError:
            # Keep the valid search results if the optional duration request is unavailable.
            details = {}
    items = []
    for row in data['items']:
        try:
            video_id = row['id']['videoId']; snippet = row['snippet']
            if not re.fullmatch(r'[A-Za-z0-9_-]{11}', video_id):
                continue
            thumbnails = snippet.get('thumbnails', {})
            thumb = next((thumbnails[name]['url'] for name in ('medium', 'default') if isinstance(thumbnails.get(name), dict) and isinstance(thumbnails[name].get('url'), str)), '')
            items.append({'videoId': video_id, 'title': str(snippet.get('title', ''))[:300],
                          'channelTitle': str(snippet.get('channelTitle', ''))[:200],
                          'channelId': str(snippet.get('channelId', ''))[:128], 'publishedAt': str(snippet.get('publishedAt', ''))[:40],
                          'thumbnailUrl': thumb, 'durationSeconds': details.get(video_id, (0, False))[0],
                          'live': details.get(video_id, (0, False))[1], 'url': f'https://www.youtube.com/watch?v={video_id}'})
        except (KeyError, TypeError):
            continue
    return {'kind': 'music-candidates', 'query': query.strip(), 'items': items}


def channel_playlists(key):
    data = _request('search', {'part': 'snippet', 'type': 'playlist', 'maxResults': 25,
                               'channelId': CHANNEL_ID, 'order': 'date'}, key)
    items = []
    for row in data['items']:
        try:
            playlist_id = row['id']['playlistId']; snippet = row['snippet']
            if not re.fullmatch(r'[A-Za-z0-9_-]{10,80}', playlist_id):
                continue
            items.append({'playlistId': playlist_id, 'title': str(snippet.get('title', ''))[:300],
                          'channelTitle': str(snippet.get('channelTitle', ''))[:200],
                          'thumbnailUrl': str(snippet.get('thumbnails', {}).get('medium', {}).get('url', ''))[:1000],
                          'url': f'https://www.youtube.com/playlist?list={playlist_id}'})
        except (KeyError, TypeError):
            continue
    return {'kind': 'music-playlists', 'channelId': CHANNEL_ID, 'items': items}


def playlist_items(playlist_id, key):
    if not isinstance(playlist_id, str) or not re.fullmatch(r'[A-Za-z0-9_-]{10,80}', playlist_id):
        raise ValueError('Choose a valid public playlist.')
    data = _request('playlistItems', {'part': 'snippet', 'playlistId': playlist_id, 'maxResults': 25}, key)
    items = []
    for row in data['items']:
        try:
            snippet = row['snippet']; video_id = snippet['resourceId']['videoId']
            if not re.fullmatch(r'[A-Za-z0-9_-]{11}', video_id):
                continue
            items.append({'videoId': video_id, 'title': str(snippet.get('title', ''))[:300],
                          'channelTitle': str(snippet.get('videoOwnerChannelTitle', snippet.get('channelTitle', '')))[:200],
                          'thumbnailUrl': str(snippet.get('thumbnails', {}).get('medium', {}).get('url', ''))[:1000],
                          'url': f'https://www.youtube.com/watch?v={video_id}'})
        except (KeyError, TypeError):
            continue
    return {'kind': 'music-playlist-items', 'playlistId': playlist_id, 'items': items}
