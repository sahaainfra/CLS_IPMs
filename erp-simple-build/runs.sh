#!/bin/bash
# runs.sh BRANCH : newest workflow runs of a branch
gh api "repos/sahaainfra/CLS_IPMs/actions/runs?branch=$1&per_page=${2:-6}" --jq '.workflow_runs[]|[.id,.name,.head_sha[0:8],.status,.conclusion,.created_at]|@tsv'
