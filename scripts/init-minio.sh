#!/bin/sh
set -eu

: "${S3_BUCKET:?Set the local S3 bucket name}"
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required
export AWS_RESPONSE_CHECKSUM_VALIDATION=when_required

s3api() {
  aws --endpoint-url http://minio:9000 s3api "$@"
}

if ! result=$(s3api head-bucket --bucket "$S3_BUCKET" 2>&1); then
  case "$result" in
    *'(404)'*|*'(NoSuchBucket)'*) s3api create-bucket --bucket "$S3_BUCKET" ;;
    *) printf '%s\n' "$result" >&2; exit 1 ;;
  esac
fi

if result=$(s3api get-bucket-policy --bucket "$S3_BUCKET" 2>&1); then
  printf '%s\n' 'The local bucket has a bucket policy. Review it before using the bucket.' >&2
  exit 1
fi

case "$result" in
  *'(NoSuchBucketPolicy)'*) printf 'Private bucket ready: %s\n' "$S3_BUCKET" ;;
  *) printf '%s\n' "$result" >&2; exit 1 ;;
esac
