select id, status_code, error_msg, left(content, 900) as content, created from net._http_response order by id desc limit 3;
